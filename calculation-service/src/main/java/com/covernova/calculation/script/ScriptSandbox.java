package com.covernova.calculation.script;

import org.codehaus.groovy.ast.ClassHelper;
import org.codehaus.groovy.ast.ClassNode;
import org.codehaus.groovy.ast.ModuleNode;
import org.codehaus.groovy.ast.Parameter;
import org.codehaus.groovy.ast.expr.*;
import org.codehaus.groovy.ast.stmt.*;
import org.codehaus.groovy.classgen.GeneratorContext;
import org.codehaus.groovy.control.CompilePhase;
import org.codehaus.groovy.control.SourceUnit;
import org.codehaus.groovy.control.customizers.CompilationCustomizer;
import org.codehaus.groovy.syntax.Types;

import java.util.List;
import java.util.Set;

/**
 * Default-deny check of a premium script's syntax tree. Scripts are written by an LLM from uploaded
 * documents or typed in the UI, so anything not listed here fails to compile: no imports, classes,
 * annotations, loops, {@code new}, or calls other than the ones named below.
 */
class ScriptSandbox extends CompilationCustomizer {

    private static final Set<String> HELPERS = Set.of("money", "reject");
    private static final Set<String> DATA_METHODS = Set.of(
            "any", "collect", "collectEntries", "contains", "containsKey", "find", "findIndexOf", "get",
            "inject", "size", "startsWith", "sum", "substring", "toInteger", "replace");
    private static final Set<String> MATH_METHODS = Set.of("abs", "ceil", "floor", "max", "min", "round", "pow");
    private static final Set<String> BANNED_NAMES = Set.of(
            "this", "super", "class", "metaClass", "binding", "owner", "delegate", "thisObject",
            "declaringClass", "classLoader", "metaPropertyValues", "properties");
    private static final Set<String> TYPES = Set.of(
            "java.lang.Object", "java.lang.String", "java.math.BigDecimal", "java.util.Map", "java.util.List",
            "double", "int", "long", "boolean", "java.lang.Double", "java.lang.Integer");
    private static final Set<Integer> OPERATORS = Set.of(
            Types.PLUS, Types.MINUS, Types.MULTIPLY, Types.DIVIDE, Types.MOD, Types.EQUAL,
            Types.PLUS_EQUAL, Types.MINUS_EQUAL, Types.MULTIPLY_EQUAL, Types.DIVIDE_EQUAL,
            Types.COMPARE_EQUAL, Types.COMPARE_NOT_EQUAL, Types.COMPARE_LESS_THAN, Types.COMPARE_LESS_THAN_EQUAL,
            Types.COMPARE_GREATER_THAN, Types.COMPARE_GREATER_THAN_EQUAL, Types.LOGICAL_AND, Types.LOGICAL_OR,
            Types.KEYWORD_IN, Types.LEFT_SQUARE_BRACKET);

    ScriptSandbox() {
        super(CompilePhase.CONVERSION);
    }

    @Override
    public void call(SourceUnit source, GeneratorContext context, ClassNode classNode) {
        ModuleNode module = source.getAST();
        if (!module.getImports().isEmpty() || !module.getStarImports().isEmpty()
                || !module.getStaticImports().isEmpty() || !module.getStaticStarImports().isEmpty()) {
            throw refuse("imports");
        }
        if (module.getClasses().size() != 1) throw refuse("class declarations");
        if (!module.getMethods().isEmpty()) throw refuse("method declarations");
        walk(module.getStatementBlock());
    }

    private static ScriptRejectedException refuse(String what) {
        return new ScriptRejectedException("SCRIPT_NOT_ALLOWED", "Premium scripts may not use " + what + ".");
    }

    private void walk(Statement statement) {
        if (statement == null || statement instanceof EmptyStatement) return;
        if (statement instanceof BlockStatement block) {
            block.getStatements().forEach(this::walk);
        } else if (statement instanceof ExpressionStatement es) {
            es.setExpression(check(es.getExpression()));
        } else if (statement instanceof ReturnStatement rs) {
            rs.setExpression(check(rs.getExpression()));
        } else if (statement instanceof IfStatement is) {
            check(is.getBooleanExpression());
            walk(is.getIfBlock());
            walk(is.getElseBlock());
        } else {
            throw refuse(statement.getClass().getSimpleName());
        }
    }

    private static void checkType(ClassNode type) {
        if (type != null && !type.equals(ClassHelper.DYNAMIC_TYPE) && !TYPES.contains(type.getName())
                && !TYPES.contains("java.lang." + type.getName()) && !TYPES.contains("java.math." + type.getName())
                && !TYPES.contains("java.util." + type.getName())) {
            throw refuse("the type " + type.getName());
        }
    }

    private void checkAll(List<Expression> list) {
        list.replaceAll(this::check);
    }

    /** Validates an expression and returns the (possibly rewritten) node to compile. */
    private Expression check(Expression e) {
        if (e == null) return null;
        if (!e.getAnnotations().isEmpty()) throw refuse("annotations");
        Expression out = e;
        if (e instanceof ConstantExpression || e instanceof EmptyExpression) {
            return e;
        } else if (e instanceof VariableExpression v) {
            String name = v.getName();
            if (BANNED_NAMES.contains(name) || Character.isUpperCase(name.charAt(0))) throw refuse("the name " + name);
            return e;
        } else if (e instanceof DeclarationExpression d) {
            if (!(d.getLeftExpression() instanceof VariableExpression v)) throw refuse("multiple assignment");
            checkType(v.getOriginType());
            check(v);
            d.setRightExpression(check(d.getRightExpression()));
            return e;
        } else if (e instanceof BinaryExpression b) {
            int op = b.getOperation().getType();
            if (!OPERATORS.contains(op)) throw refuse("the operator " + b.getOperation().getText());
            if (Types.ofType(op, Types.ASSIGNMENT_OPERATOR) && !(b.getLeftExpression() instanceof VariableExpression)) {
                throw refuse("assignment to anything but a local variable");
            }
            Expression left = check(b.getLeftExpression());
            Expression right = check(b.getRightExpression());
            if (op == Types.LEFT_SQUARE_BRACKET) {
                out = readCall(left, right);
            } else {
                b.setLeftExpression(left);
                b.setRightExpression(right);
                return e;
            }
        } else if (e instanceof PropertyExpression p) {
            String name = p.getPropertyAsString();
            if (name == null || BANNED_NAMES.contains(name) || p.isSpreadSafe() || p instanceof AttributeExpression) {
                throw refuse("that property access");
            }
            out = readCall(check(p.getObjectExpression()), new ConstantExpression(name));
        } else if (e instanceof MethodCallExpression m) {
            String name = m.getMethodAsString();
            if (name == null || m.isSpreadSafe()) throw refuse("dynamic method calls");
            if (m.isImplicitThis()) {
                if (!HELPERS.contains(name)) throw refuse("the method " + name + "()");
            } else if (m.getObjectExpression() instanceof VariableExpression v && v.getName().equals("Math")) {
                if (!MATH_METHODS.contains(name)) throw refuse("Math." + name + "()");
            } else {
                if (!DATA_METHODS.contains(name)) throw refuse("the method " + name + "()");
                m.setObjectExpression(check(m.getObjectExpression()));
            }
            m.setArguments(check(m.getArguments()));
            return e;
        } else if (e instanceof ArgumentListExpression a) {
            checkAll(a.getExpressions());
            return e;
        } else if (e instanceof TupleExpression t) {
            checkAll(t.getExpressions());
            return e;
        } else if (e instanceof ListExpression l) {
            checkAll(l.getExpressions());
            return e;
        } else if (e instanceof MapExpression map) {
            map.getMapEntryExpressions().forEach(entry -> {
                entry.setKeyExpression(check(entry.getKeyExpression()));
                entry.setValueExpression(check(entry.getValueExpression()));
            });
            return e;
        } else if (e instanceof GStringExpression g) {
            checkAll(g.getValues());
            return e;
        } else if (e instanceof ClosureExpression c) {
            if (c.getParameters() != null) {
                for (Parameter parameter : c.getParameters()) {
                    checkType(parameter.getOriginType());
                    if (parameter.hasInitialExpression()) throw refuse("default parameter values");
                }
            }
            walk(c.getCode());
            return e;
        } else if (e instanceof BooleanExpression bool) {
            // NotExpression is a subclass: rebuild so the rewritten inner expression is kept.
            Expression inner = check(bool.getExpression());
            out = bool instanceof NotExpression ? new NotExpression(inner) : new BooleanExpression(inner);
        } else if (e instanceof ElvisOperatorExpression elvis) {
            out = new ElvisOperatorExpression(check(elvis.getTrueExpression()), check(elvis.getFalseExpression()));
        } else if (e instanceof TernaryExpression t) {
            out = new TernaryExpression((BooleanExpression) check(t.getBooleanExpression()),
                    check(t.getTrueExpression()), check(t.getFalseExpression()));
        } else if (e instanceof UnaryMinusExpression u) {
            out = new UnaryMinusExpression(check(u.getExpression()));
        } else if (e instanceof UnaryPlusExpression u) {
            out = new UnaryPlusExpression(check(u.getExpression()));
        } else if (e instanceof CastExpression c) {
            checkType(c.getType());
            CastExpression cast = new CastExpression(c.getType(), check(c.getExpression()));
            cast.setCoerce(c.isCoerce());
            out = cast;
        } else {
            throw refuse(e.getClass().getSimpleName());
        }
        out.setSourcePosition(e);
        return out;
    }

    private static Expression readCall(Expression target, Expression key) {
        return new StaticMethodCallExpression(ClassHelper.make(PremiumScript.class), "read",
                new ArgumentListExpression(target, key));
    }
}
