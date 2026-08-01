import { useState } from 'react';
import { FolderPlus, LayoutDashboard } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatCents, relativeTime } from '../engine/format';
import { useStudio } from '../state/store';
import { Panel } from '../components/primitives/Panel';
import { SectionLabel, StatRow } from '../components/primitives/Bits';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';

export function ProjectsPage() {
  const projects = useStudio((s) => s.projects);
  const files = useStudio((s) => s.files);
  const components = useStudio((s) => s.components);
  const usage = useStudio((s) => s.usage);
  const activeId = useStudio((s) => s.activeProjectId);
  const setActiveProject = useStudio((s) => s.setActiveProject);
  const createProject = useStudio((s) => s.createProject);
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  return (
    <div className="scrollbar-slim flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-6 py-6">
        <header className="mb-5">
          <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Each project owns its own memory, index, registry and cost history.
          </p>
        </header>

        <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            {projects.map((project) => {
              const indexed = files.filter((f) => f.projectId === project.id).length;
              const registry = components.filter((c) => c.projectId === project.id).length;
              const spend = usage.
              filter((u) => u.projectId === project.id).
              reduce((s, u) => s + u.costCents, 0);
              return (
                <Panel
                  key={project.id}
                  title={project.name}
                  description={project.description}
                  actions={
                  <Button
                    size="xs"
                    variant={project.id === activeId ? 'secondary' : 'outline'}
                    onClick={() => {
                      setActiveProject(project.id);
                      navigate('/');
                    }}>
                    
                      {project.id === activeId ? 'Active' : 'Open'}
                    </Button>
                  }>
                  
                  <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                    <StatRow label="Indexed files" value={indexed || 'not indexed'} />
                    <StatRow label="Registry components" value={registry} />
                    <StatRow label="Memory version" value={`v${project.memoryVersion}`} />
                    <StatRow label="Spend" value={formatCents(spend)} />
                    <StatRow
                      label="Last indexed"
                      value={project.indexedAt ? relativeTime(project.indexedAt) : '—'} />
                    
                    <StatRow label="Status" value={project.status} />
                  </div>
                </Panel>);

            })}
          </div>

          <Panel title="New project" description="Starts at the first-run journey.">
            <div className="space-y-2.5">
              <label className="block">
                <SectionLabel>Name</SectionLabel>
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Helix Console"
                  className="mt-1" />
                
              </label>
              <label className="block">
                <SectionLabel>Goal</SectionLabel>
                <Textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="What should this product do, and for whom?"
                  className="mt-1 min-h-[88px]" />
                
              </label>
              <Button
                size="sm"
                className="w-full gap-1.5"
                disabled={!name.trim()}
                onClick={() => {
                  createProject(name.trim(), description.trim() || 'No goal captured yet.');
                  setName('');
                  setDescription('');
                  navigate('/memory');
                }}>
                
                <FolderPlus className="size-3.5" aria-hidden />
                Create project
              </Button>
              <p className="flex items-start gap-1.5 text-2xs text-tertiary">
                <LayoutDashboard className="mt-[2px] size-3 shrink-0" aria-hidden />
                A new project has no index, so retrieval falls back to memory docs only until you index it.
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </div>);

}