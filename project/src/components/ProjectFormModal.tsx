import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Modal } from './Modal';
import { Spinner } from './Feedback';
import { useToast } from './Toast';
import { api, ApiRequestError } from '../api';
import { usePortfolio } from '../usePortfolio';
import type { Project, ProjectInput, ProjectStatus, Coordinator } from '../types';
import { useAuth } from '../auth';

interface Props {
  open: boolean;
  onClose: () => void;
  editing?: Project | null;
}

const STATUSES: ProjectStatus[] = ['Planning', 'Ongoing', 'Completed'];

const DOMAIN_OPTIONS = [
  'Education',
  'Healthcare & Nutrition',
  'Water & Sanitation',
  'Livelihoods & Skill Development',
  'Environment & Sustainability',
  'Women Empowerment',
  'Rural Development',
  'Child Welfare',
  'Disaster Relief',
  'Other',
];

const DEFAULT_PARTNERS = [
  'Sevavardhini',
  'Local Gram Panchayat',
  'District Administration',
  'Community Health Center',
];

export function ProjectFormModal({ open, onClose, editing }: Props) {
  const { user } = useAuth();
  const { notify } = useToast();
  const { projects, reload } = usePortfolio();
  const isAdmin = user?.role === 'Admin';
  const isPM = user?.role === 'Project_Manager';
  const canManageOfficers = isAdmin || isPM;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [domainSelect, setDomainSelect] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [district, setDistrict] = useState('');
  const [funder, setFunder] = useState('');
  const [funderNA, setFunderNA] = useState(false);
  const [extraDetails, setExtraDetails] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Planning');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [managedBy, setManagedBy] = useState<number | ''>('');
  const [coordinatorIds, setCoordinatorIds] = useState<number[]>([]);

  // Partner Organisations multi-select + "Add new"
  const [availablePartners, setAvailablePartners] = useState<string[]>(DEFAULT_PARTNERS);
  const [selectedPartners, setSelectedPartners] = useState<string[]>([]);
  const [newPartner, setNewPartner] = useState('');
  const [showAddPartner, setShowAddPartner] = useState(false);

  const [managers, setManagers] = useState<Coordinator[]>([]);
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [loadingOpts, setLoadingOpts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');

  // Collect any existing partner names from loaded projects so dropdown stays populated
  useEffect(() => {
    if (!open) return;
    const fromProjects = projects.flatMap((p) => p.partner_organisations ?? []);
    const merged = Array.from(new Set([...DEFAULT_PARTNERS, ...fromProjects])).filter(Boolean);
    setAvailablePartners(merged);
  }, [open, projects]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.pro_title);
      setDescription(editing.pro_description);
      if (DOMAIN_OPTIONS.includes(editing.pro_domain)) {
        setDomainSelect(editing.pro_domain);
        setCustomDomain('');
      } else if (editing.pro_domain) {
        setDomainSelect('Other');
        setCustomDomain(editing.pro_domain);
      } else {
        setDomainSelect('');
        setCustomDomain('');
      }
      setDistrict(editing.district ?? '');
      const existingFunder = editing.pro_funder?.trim() ?? '';
      if (existingFunder.toUpperCase() === 'NA') {
        setFunder('NA');
        setFunderNA(true);
      } else {
        setFunder(existingFunder);
        setFunderNA(false);
      }
      setExtraDetails(editing.extra_details ?? '');
      setSelectedPartners(editing.partner_organisations ?? []);
      setStatus(editing.pro_status);
      setStartDate(editing.start_date);
      setEndDate(editing.end_date);
      setManagedBy(editing.pro_managed_by);
      setCoordinatorIds(editing.coordinators?.map((c) => c.user_id) ?? []);
    } else {
      setTitle('');
      setDescription('');
      setDomainSelect('');
      setCustomDomain('');
      setDistrict('');
      setFunder('');
      setFunderNA(false);
      setExtraDetails('');
      setSelectedPartners([]);
      setStatus('Planning');
      setStartDate('');
      setEndDate('');
      setManagedBy(isPM && user ? user.user_id : '');
      setCoordinatorIds([]);
    }
    setNewPartner('');
    setShowAddPartner(false);
    setErrors({});
    setFormError('');
  }, [open, editing, isPM, user]);

  useEffect(() => {
    if (!open || !canManageOfficers) return;
    let active = true;
    setLoadingOpts(true);
    (async () => {
      try {
        const [mRes, cRes] = await Promise.all([
          isAdmin ? api.projects.managers() : Promise.resolve({ success: true, managers: [] as Coordinator[] }),
          api.projects.coordinators(),
        ]);
        if (!active) return;
        setManagers(mRes.managers ?? []);
        setCoordinators(cRes.coordinators ?? []);
      } catch {
        // non-fatal
      } finally {
        if (active) setLoadingOpts(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, canManageOfficers, isAdmin]);

  const toggleCoordinator = (id: number) => {
    setCoordinatorIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const togglePartner = (partner: string) => {
    setSelectedPartners((prev) =>
      prev.includes(partner) ? prev.filter((p) => p !== partner) : [...prev, partner],
    );
  };

  const handleAddPartner = () => {
    const trimmed = newPartner.trim();
    if (!trimmed) return;
    if (!availablePartners.includes(trimmed)) {
      setAvailablePartners((prev) => [...prev, trimmed]);
    }
    if (!selectedPartners.includes(trimmed)) {
      setSelectedPartners((prev) => [...prev, trimmed]);
    }
    setNewPartner('');
    setShowAddPartner(false);
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setFormError('');

    if (endDate && startDate && endDate < startDate) {
      setErrors((p) => ({ ...p, end_date: 'End date cannot be before start date.' }));
      return;
    }

    const finalDomain = domainSelect === 'Other' ? customDomain.trim() : domainSelect.trim();
    if (!finalDomain) {
      setErrors((p) => ({ ...p, pro_domain: 'Please select or enter a domain.' }));
      return;
    }

    const isEdit = !!editing;
    const body: ProjectInput = {
      pro_title: title.trim(),
      pro_description: description.trim(),
      pro_domain: finalDomain,
      pro_funder: funderNA ? 'NA' : funder.trim(),
      pro_status: status,
      start_date: startDate,
      end_date: endDate,
      district: district.trim(),
      partner_organisations: selectedPartners,
      extra_details: extraDetails.trim(),
    };

    if (isAdmin && managedBy !== '') {
      body.pro_managed_by = Number(managedBy);
    } else if (isPM && user && !isEdit) {
      body.pro_managed_by = user.user_id;
    }

    if (canManageOfficers) {
      body.coordinator_ids = coordinatorIds;
    }

    setSaving(true);
    try {
      if (isEdit) {
        await api.projects.update(editing!.pro_id, body);
        notify('Project updated.');
      } else {
        await api.projects.create(body);
        notify('Project created.');
      }
      await reload();
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFormError(err.message);
        if (err.errors && !Array.isArray(err.errors)) setErrors(err.errors as Record<string, string>);
      } else {
        setFormError('Cannot reach the server, please try again.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit Project' : 'Create New Project'} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label className="field-label">Project Title</label>
          <input
            className="field-input"
            placeholder="Enter project title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          {errors.pro_title && <p className="field-error">{errors.pro_title}</p>}
        </div>

        <div>
          <label className="field-label">Description</label>
          <textarea
            className="field-input min-h-[84px] resize-y"
            placeholder="Brief project overview and goals"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
          {errors.pro_description && <p className="field-error">{errors.pro_description}</p>}
        </div>

        {/* Domain Dropdown + District */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="field-label">Domain</label>
            <select
              className="field-select"
              value={domainSelect}
              onChange={(e) => setDomainSelect(e.target.value)}
              required
            >
              <option value="">Select a domain…</option>
              {DOMAIN_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {domainSelect === 'Other' && (
              <input
                className="field-input mt-2"
                placeholder="Specify custom domain"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
              />
            )}
            {errors.pro_domain && <p className="field-error">{errors.pro_domain}</p>}
          </div>

          <div>
            <label className="field-label">District</label>
            <input
              className="field-input"
              placeholder="e.g. Thane, Pune, Nashik"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            />
            {errors.district && <p className="field-error">{errors.district}</p>}
          </div>
        </div>

        {/* Optional CSR with NA toggle + Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="field-label mb-0">CSR / Funding Company</label>
              <label className="inline-flex items-center gap-1.5 text-xs text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={funderNA}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFunderNA(checked);
                    setFunder(checked ? 'NA' : '');
                  }}
                  className="rounded border-border text-saffron focus:ring-saffron"
                />
                <span>Mark as NA</span>
              </label>
            </div>
            <input
              className="field-input disabled:bg-cream/60 disabled:text-muted"
              placeholder="Optional (or mark as NA)"
              value={funderNA ? 'NA' : funder}
              disabled={funderNA}
              onChange={(e) => setFunder(e.target.value)}
            />
            {errors.pro_funder && <p className="field-error">{errors.pro_funder}</p>}
          </div>

          <div>
            <label className="field-label">Status</label>
            <select
              className="field-select"
              value={status}
              onChange={(e) => setStatus(e.target.value as ProjectStatus)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Partner Organisations Multi-Select with Add New */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="field-label mb-0">Partner Organisations</label>
            <button
              type="button"
              onClick={() => setShowAddPartner((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-saffron hover:underline cursor-pointer"
            >
              <Plus size={14} /> Add new
            </button>
          </div>

          {showAddPartner && (
            <div className="flex items-center gap-2 mb-2.5">
              <input
                type="text"
                className="field-input flex-1"
                placeholder="Enter new partner organisation name"
                value={newPartner}
                onChange={(e) => setNewPartner(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPartner();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleAddPartner}
                className="btn-primary py-2 px-3 text-xs shrink-0"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddPartner(false);
                  setNewPartner('');
                }}
                className="p-2 rounded-lg text-muted hover:bg-cream cursor-pointer"
                aria-label="Cancel adding partner"
              >
                <X size={16} />
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {availablePartners.map((partner) => {
              const active = selectedPartners.includes(partner);
              return (
                <button
                  key={partner}
                  type="button"
                  onClick={() => togglePartner(partner)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#001CE8] text-white border-[#001CE8]'
                      : 'bg-white text-muted border-border hover:border-[#001CE8]/50'
                  }`}
                >
                  {partner}
                </button>
              );
            })}
          </div>
          {selectedPartners.length > 0 && (
            <p className="text-[11px] text-muted mt-1.5">
              Selected: {selectedPartners.join(', ')}
            </p>
          )}
        </div>

        {/* Dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="field-label">Start Date</label>
            <input
              type="date"
              className="field-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
            {errors.start_date && <p className="field-error">{errors.start_date}</p>}
          </div>
          <div>
            <label className="field-label">End Date</label>
            <input
              type="date"
              className="field-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
            />
            {errors.end_date && <p className="field-error">{errors.end_date}</p>}
          </div>
        </div>

        {/* Extra Details */}
        <div>
          <label className="field-label">Extra Details (Optional)</label>
          <textarea
            className="field-input min-h-[72px] resize-y"
            placeholder="Any additional notes, locations, target beneficiaries, or implementation details"
            value={extraDetails}
            onChange={(e) => setExtraDetails(e.target.value)}
          />
        </div>

        {/* Admin: Project Manager Picker */}
        {isAdmin && (
          <div>
            <label className="field-label">Project Manager</label>
            {loadingOpts ? (
              <div className="flex items-center gap-2 text-sm text-muted py-2">
                <Spinner size={16} /> Loading managers…
              </div>
            ) : (
              <select
                className="field-select"
                value={managedBy}
                onChange={(e) => setManagedBy(e.target.value ? Number(e.target.value) : '')}
                required={!editing}
              >
                <option value="">Select a manager…</option>
                {managers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.user_name}
                  </option>
                ))}
              </select>
            )}
            {errors.pro_managed_by && <p className="field-error">{errors.pro_managed_by}</p>}
          </div>
        )}

        {/* Admin & Project Manager: Project Officer Picker */}
        {canManageOfficers && (
          <div>
            <label className="field-label">Project Officers</label>
            {loadingOpts ? (
              <div className="flex items-center gap-2 text-sm text-muted py-2">
                <Spinner size={16} /> Loading project officers…
              </div>
            ) : coordinators.length === 0 ? (
              <p className="text-sm text-muted">No project officers available.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {coordinators.map((c) => {
                  const active = coordinatorIds.includes(c.user_id);
                  return (
                    <button
                      key={c.user_id}
                      type="button"
                      onClick={() => toggleCoordinator(c.user_id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                        active
                          ? 'bg-saffron text-white border-saffron'
                          : 'bg-white text-muted border-border hover:border-saffron'
                      }`}
                    >
                      {c.user_name}
                    </button>
                  );
                })}
              </div>
            )}
            {errors.coordinator_ids && <p className="field-error">{errors.coordinator_ids}</p>}
          </div>
        )}

        {formError && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {formError}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Spinner size={16} className="border-white border-t-transparent" /> : null}
            {editing ? 'Save Changes' : 'Create Project'}
          </button>
        </div>
      </form>
    </Modal>
  );
}