# Premium scripts

One folder per product: `<PRODUCT-CODE>/premium.groovy`. The calculation service runs it for every quote on the
Illustration page, and picks up edits without a restart.

- **Built-in products** (folder with only `premium.groovy`): edit the file here. The API cannot overwrite them.
- **Onboarded products** also have `product.json` (age, term, sum assured limits, payment modes). They are saved
  from the app: drafted from the uploaded document, or edited under Configuration > Calculation Rules.

## Script contract

Inputs: `gender`, `age`, `smoker`, `sumAssured`, `policyTerm`, `ppt`, `medicalLoadingPct`.
Helpers: `money(x)` (2 decimals) and `reject(code, message)`.
Return: the map built at the end of any script here, with one `modes` entry per payment mode.

Scripts run in a restricted form of Groovy: no imports, classes, methods, loops, `new`, annotations or `@`,
and only a short list of method calls (see `ScriptSandbox.java`).

## API (under `/bancs-calc/api/v1/premium-scripts`)

`GET /` list, `GET /{code}` read, `PUT /{code}` save (`{script, product}`), `POST /{code}/calculate`.
The API has no authentication, like the rest of this service: keep it on a trusted network.
