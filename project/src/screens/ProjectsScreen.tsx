import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  FolderKanban,
  ArrowLeft,
  Pencil,
  Archive,
  Users2,
  MapPin,
  Building2,
} from 'lucide-react';
import { useAuth } from '../auth';
import { api, ApiRequestError } from '../api';
import { usePortfolio, progressForProject } from '../usePortfolio';
import { useToast } from '../components/Toast';
import { confirm } from '../components/Confirm';
import { InlineLoader, ErrorState, EmptyState } from '../components/Feedback';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { Modal } from '../components/Modal';
import { projectStatusBadgeClass, formatDate, durationDays } from '../lib/format';
import type { Project, ProjectStatus } from '../types';

const STATUS_FILTERS: ('All' | ProjectStatus)[] = ['All', 'Ongoing', 'Planning', 'Completed'];
const STATUS_ORDER: Record<ProjectStatus, number> = { Ongoing: 0, Planning: 1, Completed: 2 };

export function ProjectsScreen() {
  const { user } = useAuth();
  const { notify } = useToast();
  const { projects, tasks, loading, error, reload } = usePortfolio();
  const isAdmin = user?.role === 'Admin';
  const isPM = user?.role === 'Project_Manager';
  const canCreate = isAdmin || isPM;

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus>('All');
  const [partnerFilter, setPartnerFilter] = useState('All');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [detail, setDetail] = useState<Project | null>(null);

  // Build unique partner filter options from all loaded projects
  const partnerOptions = useMemo(() => {
    const set = new Set<string>();
    projects.forEach((p) => {
      (p.partner_organisations ?? []).forEach((partner) => {
        if (partner.trim()) set.add(partner.trim());
      });
    });
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [projects]);

  const filtered = useMemo(() => {
    const list = projects.filter((p) => {
      if (statusFilter !== 'All' && p.pro_status !== statusFilter) return false;
      if (
        partnerFilter !== 'All' &&
        !(p.partner_organisations ?? []).includes(partnerFilter)
      ) {
        return false;
      }
      if (query.trim()) {
        const q = query.toLowerCase();
        const partnerMatch = (p.partner_organisations ?? []).some((partner) =>
          partner.toLowerCase().includes(q),
        );
        return (
          p.pro_title.toLowerCase().includes(q) ||
          p.pro_description.toLowerCase().includes(q) ||
          p.pro_domain.toLowerCase().includes(q) ||
          (p.district ?? '').toLowerCase().includes(q) ||
          (p.pro_funder ?? '').toLowerCase().includes(q) ||
          partnerMatch
        );
      }
      return true;
    });
    return list.sort((a, b) => {
      const byStatus = (STATUS_ORDER[a.pro_status] ?? 99) - (STATUS_ORDER[b.pro_status] ?? 99);
      if (byStatus !== 0) return byStatus;
      return a.pro_title.localeCompare(b.pro_title);
    });
  }, [projects, statusFilter, partnerFilter, query]);

  async function handleArchive(p: Project) {
    const ok = await confirm({
      title: 'Archive Project',
      message: `Archive "${p.pro_title}"? Archived projects are hidden from the workspace.`,
      confirmLabel: 'Archive',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.projects.remove(p.pro_id);
      notify('Project archived.');
      await reload();
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Cannot reach the server, please try again', 'error');
    }
  }

  function openEdit(p: Project) {
    setEditing(p);
    setFormOpen(true);
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  if (loading) return <InlineLoader label="Loading projects…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/70">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-semibold text-charcoal">
            Projects Directory
          </h1>
          <p className="text-sm text-muted mt-0.5">
            Explore projects, partner organisations, districts, delivery progress, and assignments.
          </p>
        </div>
        {canCreate && (
          <button type="button" onClick={openCreate} className="btn-primary self-start sm:self-auto">
            <Plus size={18} /> New Project
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 flex-1 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20">
  <Search size={16} className="shrink-0 text-stone-400" />
  <input
    type="text"
    value={query}
    onChange={(e) => setQuery(e.target.value)}
    placeholder="Search projects, partners, districts, or CSR..."
    className="w-full !border-0 !bg-transparent !p-0 !m-0 !shadow-none !rounded-none text-sm text-stone-800 placeholder:text-stone-400 focus:!outline-none focus:!ring-0"
  />
</div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={partnerFilter}
            onChange={(e) => setPartnerFilter(e.target.value)}
            className="field-select py-1.5 text-xs min-w-[170px]"
            aria-label="Filter by partner organisation"
          >
            {partnerOptions.map((partner) => (
              <option key={partner} value={partner}>
                {partner === 'All' ? 'All Partners' : partner}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === s
                    ? 'bg-charcoal text-white'
                    : 'bg-white text-muted border border-border'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No projects found"
          subtitle="Try adjusting your search or filters."
          icon={<FolderKanban size={24} />}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {filtered.map((p) => {
            const pct = progressForProject(p.pro_id, tasks);
            return (
              <div key={p.pro_id} className="card-hover p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <span className={`badge ${projectStatusBadgeClass(p.pro_status)}`}>{p.pro_status}</span>
                    <span className="text-xs text-muted text-right">
                      {p.pro_funder?.trim() ? `CSR: ${p.pro_funder}` : 'CSR: NA'}
                    </span>
                  </div>
                  <h3 className="text-xl font-heading font-semibold text-charcoal mb-2">{p.pro_title}</h3>
                  <p className="text-xs text-muted leading-relaxed mb-4 line-clamp-3">{p.pro_description}</p>

                  <div className="space-y-2 text-xs text-muted mb-4">
                    <div className="flex items-center gap-1.5">
                      <span className="text-saffron"><Users2 size={14} /></span>
                      <span>
                        Lead: <strong className="text-charcoal">{p.manager_name}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-saffron"><FolderKanban size={14} /></span>
                      <span>Project Officers: {p.coordinators?.length ?? 0}</span>
                    </div>
                    {p.district && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-saffron"><MapPin size={14} /></span>
                        <span>District: <strong className="text-charcoal">{p.district}</strong></span>
                      </div>
                    )}
                    {p.partner_organisations && p.partner_organisations.length > 0 && (
                      <div className="flex items-start gap-1.5">
                        <span className="text-[#001CE8] mt-0.5"><Building2 size={14} /></span>
                        <span className="line-clamp-2">
                          Partners: <strong className="text-charcoal">{p.partner_organisations.join(', ')}</strong>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-border/70">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-charcoal">{pct}% Delivery</span>
                    <span className="text-muted">
                      {formatDate(p.start_date)} → {formatDate(p.end_date)}
                      {durationDays(p.start_date, p.end_date) !== null &&
                        ` (${durationDays(p.start_date, p.end_date)} days)`}
                    </span>
                  </div>
                  <div className="w-full bg-cream h-2.5 rounded-full overflow-hidden border border-border">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: pct === 100 ? '#F47B20' : '#F9B233' }}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetail(p)}
                      className="text-xs font-semibold text-saffron hover:underline cursor-pointer"
                    >
                      View details →
                    </button>
                    <div className="ml-auto flex items-center gap-1">
                      {(isAdmin || isPM) && (
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="w-8 h-8 rounded-lg text-muted hover:text-saffron hover:bg-cream flex items-center justify-center cursor-pointer"
                          title="Edit project"
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleArchive(p)}
                          className="w-8 h-8 rounded-lg text-muted hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                          title="Archive project"
                        >
                          <Archive size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ProjectFormModal open={formOpen} onClose={() => setFormOpen(false)} editing={editing} />
      <ProjectDetailModal
        project={detail}
        onClose={() => setDetail(null)}
        onEdit={(p) => {
          setDetail(null);
          openEdit(p);
        }}
      />
    </div>
  );
}

function ProjectDetailModal({
  project,
  onClose,
  onEdit,
}: {
  project: Project | null;
  onClose: () => void;
  onEdit: (p: Project) => void;
}) {
  const { user } = useAuth();
  const { tasks } = usePortfolio();
  if (!project) return null;
  const pct = progressForProject(project.pro_id, tasks);
  const canEdit = user?.role === 'Admin' || user?.role === 'Project_Manager';

  return (
    <Modal open={!!project} onClose={onClose} title={project.pro_title} size="lg">
      <div className="space-y-5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`badge ${projectStatusBadgeClass(project.pro_status)}`}>{project.pro_status}</span>
          <span className="text-xs text-muted">{project.pro_domain}</span>
          {project.district && (
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-cream border border-border text-charcoal">
              {project.district}
            </span>
          )}
        </div>

        <p className="text-sm text-muted leading-relaxed">{project.pro_description}</p>

        {project.extra_details && (
          <div className="rounded-xl bg-cream/40 border border-border/70 p-3.5 text-sm text-charcoal">
            <p className="text-[11px] uppercase font-semibold text-muted mb-1">Extra Details</p>
            <p className="whitespace-pre-wrap">{project.extra_details}</p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="card p-4">
            <p className="text-xs text-muted mb-1">Project Manager</p>
            <p className="font-medium text-charcoal">{project.manager_name}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-muted mb-1">Timeline</p>
            <p className="font-medium text-charcoal">
              {formatDate(project.start_date)} → {formatDate(project.end_date)}
              {durationDays(project.start_date, project.end_date) !== null &&
                ` (${durationDays(project.start_date, project.end_date)} days)`}
            </p>
          </div>
        </div>

        <div>
          <p className="text-xs text-muted mb-2">Delivery Progress ({pct}%)</p>
          <div className="w-full bg-cream h-3 rounded-full overflow-hidden border border-border">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${pct}%`, backgroundColor: pct === 100 ? '#F47B20' : '#F9B233' }}
            />
          </div>
        </div>

        {project.partner_organisations && project.partner_organisations.length > 0 && (
          <div>
            <p className="text-xs text-muted mb-2">Partner Organisations</p>
            <div className="flex flex-wrap gap-2">
              {project.partner_organisations.map((partner) => (
                <span
                  key={partner}
                  className="px-3 py-1.5 rounded-lg bg-[#001CE8]/5 border border-[#001CE8]/20 text-xs font-medium text-[#001CE8]"
                >
                  {partner}
                </span>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-xs text-muted mb-2">Project Officers</p>
          {project.coordinators && project.coordinators.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {project.coordinators.map((c) => (
                <span
                  key={c.user_id}
                  className="px-3 py-1.5 rounded-lg bg-cream border border-border text-xs font-medium text-charcoal"
                >
                  {c.user_name}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">No project officers assigned.</p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-border/70">
          <button type="button" onClick={onClose} className="btn-secondary">
            <ArrowLeft size={16} /> Close
          </button>
          {canEdit && (
            <button type="button" onClick={() => onEdit(project)} className="btn-primary">
              <Pencil size={16} /> Edit Project
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}