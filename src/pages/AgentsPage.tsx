import { AGENT_LIST } from '../engine/agents';
import { defaultModelForClass, getModel, listModels, modelQuality } from '../engine/modelCatalog';
import { AGENT_MODEL_CLASS, CLASS_META } from '../engine/modelClasses';
import { formatTokens } from '../engine/format';
import { useStudio } from '../state/store';
import { AgentAvatar, SectionLabel, StatRow } from '../components/primitives/Bits';
import { Panel } from '../components/primitives/Panel';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/Select';

export function AgentsPage() {
  const settings = useStudio((s) => s.settings);
  const setSettings = useStudio((s) => s.setSettings);

  return (
    <div className="scrollbar-slim flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-6 py-6">
        <header className="mb-5">
          <h1 className="text-xl font-semibold tracking-tight">AI Agents</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every agent is a typed module with a narrow role, a quality floor and a context policy that
            caps what it can ever see.
          </p>
        </header>

        <div className="grid gap-3 md:grid-cols-2">
          {AGENT_LIST.map((agent) => {
            const override = settings.modelOverrides[agent.id];
            const assignedClass = AGENT_MODEL_CLASS[agent.id];
            const resolved = defaultModelForClass(assignedClass);
            return (
              <Panel
                key={agent.id}
                title={agent.name}
                description={agent.role}
                actions={
                agent.internal ?
                <span className="rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-tertiary">
                      internal
                    </span> :

                <AgentAvatar agent={agent.id} accent={agent.accent} />

                }>
                
                <StatRow label="Quality floor" value={`${agent.qualityFloor}/5`} />
                <StatRow label="Capabilities" value={agent.requiredCapabilities.join(', ') || '—'} />
                <StatRow label="Token budget" value={formatTokens(agent.contextPolicy.tokenBudget)} />
                <StatRow
                  label="Tier A docs"
                  value={agent.contextPolicy.tierADocs.join(', ') || 'none'} />
                
                <StatRow
                  label="Tier B (full) docs"
                  value={agent.contextPolicy.tierBDocs.join(', ') || 'none'} />
                
                <StatRow label="Reads source" value={agent.contextPolicy.needsSource ? 'yes' : 'no'} />
                <StatRow label="Capability class" value={CLASS_META[assignedClass].token} />
                <StatRow
                  label="Resolves to today"
                  value={resolved ? `${resolved.displayName} · ${resolved.limits.rpd} req/day` : '—'} />
                
                {agent.id === 'component' &&
                <StatRow label="On QA failure" value="escalates to class:reasoning" />
                }
                {agent.id === 'qualityReview' &&
                <StatRow label="Judge rule" value="must differ from the model under review" />
                }

                {!agent.internal &&
                <div className="mt-2.5">
                    <SectionLabel>Model override</SectionLabel>
                    <Select
                    value={override ?? 'auto'}
                    onValueChange={(value) => {
                      const next = { ...settings.modelOverrides };
                      if (value === 'auto') delete next[agent.id];else
                      next[agent.id] = value;
                      setSettings({ modelOverrides: next });
                    }}>
                    
                      <SelectTrigger size="sm" className="mt-1 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Router decides</SelectItem>
                        {listModels().map((model) =>
                      <SelectItem key={model.id} value={model.id}>
                            {model.displayName} · {CLASS_META[model.modelClass].token} ·{' '}
                            {modelQuality(model, agent.id)}/5 for this role
                          </SelectItem>
                      )}
                      </SelectContent>
                    </Select>
                    {override &&
                  <p className="mt-1 text-2xs text-warning">
                        Router bypassed — {getModel(override).displayName} pinned.
                      </p>
                  }
                  </div>
                }
              </Panel>);

          })}
        </div>
      </div>
    </div>);

}