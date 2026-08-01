import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TooltipProvider } from './components/ui/Tooltip';
import { AppShell } from './components/shell/AppShell';
import { WorkspacePage } from './pages/WorkspacePage';
import { ProjectsPage } from './pages/ProjectsPage';
import { MemoryPage } from './pages/MemoryPage';
import { AgentsPage } from './pages/AgentsPage';
import { DesignPresetsPage } from './pages/DesignPresetsPage';
import { SkillPresetsPage } from './pages/SkillPresetsPage';
import { ComponentsPage } from './pages/ComponentsPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { LabProvidersPage } from './pages/lab/LabProvidersPage';
import { LabPlaygroundPage } from './pages/lab/LabPlaygroundPage';
import { LabPromptsPage } from './pages/lab/LabPromptsPage';
import { LabDatasetsPage } from './pages/lab/LabDatasetsPage';
import { LabExperimentsPage } from './pages/lab/LabExperimentsPage';
import { LabResultsPage } from './pages/lab/LabResultsPage';
import { LabRouterPage } from './pages/lab/LabRouterPage';
import { LabObservePage } from './pages/lab/LabObservePage';
import { LabReviewPage } from './pages/lab/LabReviewPage';

export function App() {
  return (
    <TooltipProvider delayDuration={220}>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<WorkspacePage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/memory" element={<MemoryPage />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/design-presets" element={<DesignPresetsPage />} />
            <Route path="/skill-presets" element={<SkillPresetsPage />} />
            <Route path="/components" element={<ComponentsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/lab" element={<Navigate to="/lab/playground" replace />} />
            <Route path="/lab/providers" element={<LabProvidersPage />} />
            <Route path="/lab/playground" element={<LabPlaygroundPage />} />
            <Route path="/lab/prompts" element={<LabPromptsPage />} />
            <Route path="/lab/datasets" element={<LabDatasetsPage />} />
            <Route path="/lab/experiments" element={<LabExperimentsPage />} />
            <Route path="/lab/results" element={<LabResultsPage />} />
            <Route path="/lab/router" element={<LabRouterPage />} />
            <Route path="/lab/observe" element={<LabObservePage />} />
            <Route path="/lab/review" element={<LabReviewPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </TooltipProvider>);

}