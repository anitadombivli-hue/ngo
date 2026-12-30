import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Modal } from './Modal';
import { Spinner } from './Feedback';
import { useToast } from './Toast';
import { api, ApiRequestError } from '../api';
import { usePortfolio } from '../usePortfolio';
import { useLookups } from '../useLookups';
import type { Project, ProjectInput, ProjectStatus, Coordinator } from '../types';
import { useAuth } from '../auth';

interface Props {
  open: boolean;
  onClose: () => void;
  editing?: Project | null;
}

const STATUSES: ProjectStatus[] = ['Planning', 'Ongoing', 'Completed'];

const ADD_NEW = '__add_new__';

export function ProjectFormModal({ open, onClose, editing }: Props) {
  const { user } = useAuth();
  const { notify } = useToast();
  const { reload } = usePortfolio();
  const { lookups, failed: lookupsFailed } = useLookups(open);
  const isAdmin = user?.role === 'Admin';
  const isPM = user?.role === 'Project_Manager';
  const canManageOfficers = isAdmin || isPM;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [domainSelect, setDomainSelect] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [location, setLocation] = useState('');
  const [funderSelect, setFunderSelect] = useState('NA');
  const [customFunder, setCustomFunder] = useState('');
  const [extraDetails, setExtraDetails] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Planning');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [managedBy, setManagedBy] = useState<number | ''>('');
  const [coordinatorIds, setCoordinatorIds] = useState<number[]>([]);

  // Partner Organisations multi-select + "Add new"
  const [extraPartners, setExtraPartners] = useState<string[]>([]);
  const [selectedPartners, setSelectedPartners] = useState<string[]>([]);
  const [newPartner, setNewPartner] = useState('');
  const [showAddPartner, setShowAddPartner] = useState(false);

  const [managers, setManagers] = useState<Coordinator[]>([]);
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [loadingOpts, setLoadingOpts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');

  // Options = what the backend has, plus anything just typed or already on this project
  const domainOptions = Array.from(
    new Set([...lookups.domains, ...(editing?.pro_domain ? [editing.pro_domain] : [])]),
  );
  const funderOptions = Array.from(
    new Set([...lookups.funders, ...(editing?.pro_funder ? [editing.pro_funder] : [])]),
  );
  const availablePartners = Array.from(
    new Set([...lookups.partners.map((p) => p.partner_name), ...extraPartners, ...selectedPartners]),
  );

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.pro_title);
      setDescription(editing.pro_description);
      setDomainSelect(editing.pro_domain ?? '');
      setCustomDomain('');
      setLocation(editing.pro_location ?? '');
      const existingFunder = editing.pro_funder?.trim() ?? '';
      setFunderSelect(existingFunder || 'NA');
      setCustomFunder('');
      setExtraDetails(editing.pro_details ?? '');
      setSelectedPartners(editing.partners ?? []);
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
      setLocation('');
      setFunderSelect('NA');
      setCustomFunder('');
      setExtraDetails('');
      setSelectedPartners([]);
      setStatus('Planning');
      setStartDate('');
      setEndDate('');
      setManagedBy(isPM && user ? user.user_id : '');
      setCoordinatorIds([]);
    }
    setNewPartner('');
    setExtraPartners([]);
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
    // N/A means "no partner": nothing to add
    if (/^n\.?\/?a\.?$/i.test(trimmed)) {
      setNewPartner('');
      setShowAddPartner(false);
      return;
    }
    const existing = availablePartners.find((p) => p.toLowerCase() === trimmed.toLowerCase());
    const name = existing ?? trimmed;
    if (!existing) setExtraPartners((prev) => [...prev, name]);
    if (!selectedPartners.includes(name)) setSelectedPartners((prev) => [...prev, name]);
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

    const finalDomain = domainSelect === ADD_NEW ? customDomain.trim() : domainSelect.trim();
    if (!finalDomain) {
      setErrors((p) => ({ ...p, pro_domain: 'Please select or enter a domain.' }));
      return;
    }
    if (!location.trim()) {
      setErrors((p) => ({ ...p, pro_location: 'Location is required.' }));
      return;
    }
    const finalFunder = funderSelect === ADD_NEW ? customFunder.trim() : funderSelect;
    if (funderSelect === ADD_NEW && !finalFunder) {
      setErrors((p) => ({ ...p, pro_funder: 'Enter the CSR / funding company name, or choose N/A.' }));
      return;
    }

    const isEdit = !!editing;
    const body: ProjectInput = {
      pro_title: title.trim(),
      pro_description: description.trim(),
      pro_domain: finalDomain,
      pro_funder: finalFunder || 'NA',
      pro_status: status,
      start_date: startDate,
      end_date: endDate,
      pro_location: location.trim(),
      partners: selectedPartners,
      pro_details: extraDetails.trim(),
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

        {/* Domain Dropdown + Location */}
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
              {domainOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
              <option value={ADD_NEW}>+ Add new domain…</option>
            </select>
            {domainSelect === ADD_NEW && (
              <input
                className="field-input mt-2"
                placeholder="Name of the new domain"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
              />
            )}
            {errors.pro_domain && <p className="field-error">{errors.pro_domain}</p>}
          </div>

          <div>
            <label className="field-label">Location *</label>
            <input
              className="field-input"
              placeholder="e.g. Thane, Shahapur village, Pune"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={150}
              required
            />
            {errors.pro_location && <p className="field-error">{errors.pro_location}</p>}
          </div>
        </div>

        {/* Optional CSR with NA toggle + Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="field-label">CSR / Funding Company (optional)</label>
            <select
              className="field-select"
              value={funderSelect}
              onChange={(e) => setFunderSelect(e.target.value)}
            >
              {funderOptions.map((f) => (
                <option key={f} value={f}>
                  {f === 'NA' ? 'N/A' : f}
                </option>
              ))}
              <option value={ADD_NEW}>+ Add new…</option>
            </select>
            {funderSelect === ADD_NEW && (
              <input
                className="field-input mt-2"
                placeholder="Name of the CSR / funding company"
                value={customFunder}
                onChange={(e) => setCustomFunder(e.target.value)}
                maxLength={150}
              />
            )}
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
            <label className="field-label mb-0">Partnering Organisations (optional, N/A if none)</label>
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
          <label className="field-label">Other Details (Optional)</label>
          <textarea
            className="field-input min-h-[72px] resize-y"
            placeholder="Any additional notes, locations, target beneficiaries, or implementation details"
            value={extraDetails}
            onChange={(e) => setExtraDetails(e.target.value)}
            maxLength={2000}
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

        {lookupsFailed && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
            Could not load the dropdown options from the server. You can still add new ones by typing.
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