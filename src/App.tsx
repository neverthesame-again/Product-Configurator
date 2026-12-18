import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout'
import { WorkflowIndex } from '@/components/workflow'
import Dashboard from '@/pages/Dashboard'
import ProductSearch from '@/pages/ProductSearch'
import UploadDocuments from '@/pages/UploadDocuments'
import Processing from '@/pages/Processing'
import Configuration from '@/pages/Configuration'
import DocumentSummary from '@/pages/DocumentSummary'
import Validation from '@/pages/Validation'
import InsuranceAdvisor from '@/pages/InsuranceAdvisor'
import RiskManager from '@/pages/RiskManager'
import BancsConfigurator from '@/pages/BancsConfigurator'
import { Approvals, DocumentRepository, SettingsPage } from '@/pages/Secondary'

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/advisor" replace />} />
        <Route path="advisor" element={<InsuranceAdvisor />} />
        <Route path="risk-manager" element={<RiskManager />} />
        <Route path="bancs-configurator" element={<BancsConfigurator />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="products" element={<ProductSearch />} />
        <Route path="workflow" element={<WorkflowIndex />} />
        <Route path="workflow/upload" element={<UploadDocuments />} />
        <Route path="workflow/processing" element={<Processing />} />
        <Route path="workflow/configuration" element={<Navigate to="/workflow/configuration/basic" replace />} />
        <Route path="workflow/configuration/:section" element={<Configuration />} />
        <Route path="workflow/documents" element={<DocumentSummary />} />
        <Route path="workflow/validation" element={<Validation />} />
        <Route path="documents" element={<DocumentRepository />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/products" replace />} />
      </Route>
    </Routes>
  )
}
