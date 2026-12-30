import { useEffect, useState } from 'react';
import { MessageSquareText, Send } from 'lucide-react';
import { api, ApiRequestError } from '../api';
import { useAuth } from '../auth';
import { useToast } from './Toast';
import { Spinner } from './Feedback';
import { formatDate } from '../lib/format';
import type { Task, TaskRemark } from '../types';

interface Props {
  task: Task;
}

export function TaskRemarks({ task }: Props) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [remarks, setRemarks] = useState<TaskRemark[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isAssignedCoordinator = user?.role === 'Coordinator' && task.task_assigned_to === user.user_id;

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const res = await api.tasks.remarks(task.task_id);
        if (!active) return;
        setRemarks(res.remarks ?? []);
      } catch {
        if (active) setRemarks([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [task.task_id]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const remark = text.trim();
    if (!remark) return;
    setSubmitting(true);
    try {
      await api.tasks.addRemark(task.task_id, { remark_text: remark });
      const fresh = await api.tasks.remarks(task.task_id);
      setRemarks(fresh.remarks ?? []);
      setText('');
    } catch (err) {
      notify(err instanceof ApiRequestError ? err.message : 'Cannot reach the server, please try again', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const sorted = [...remarks].sort(
    (a, b) => new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime(),
  );

  return (
    <div className="mt-3 w-full rounded-xl bg-cream/50 border border-border/60 p-3 space-y-2">
      <p className="text-xs font-semibold text-charcoal flex items-center gap-1.5">
        <MessageSquareText size={14} className="text-saffron" /> Remark History
      </p>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-muted py-1">
          <Spinner size={14} /> Loading remarks…
        </div>
      ) : sorted.length === 0 ? (
        <p className="text-xs text-muted">No remarks yet.</p>
      ) : (
        <ol className="space-y-1.5">
          {sorted.map((r) => (
            <li key={r.remark_id} className="text-xs text-charcoal leading-relaxed">
              <span className="font-medium">{r.remark_by ?? r.created_by_name ?? 'User'}</span>
              <span className="text-muted"> · {formatDate(r.created_at)} · </span>
              {r.remark_reason && (
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-amber-100 text-amber-800 font-medium">
                  {r.remark_reason}
                </span>
              )}
              {r.remark_text ?? r.remark}
            </li>
          ))}
        </ol>
      )}

      {isAssignedCoordinator && (
        <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            className="field-input text-xs"
            placeholder="Add a remark…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="submit"
            disabled={submitting || !text.trim()}
            className="w-8 h-8 rounded-lg bg-saffron text-white flex items-center justify-center disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Submit remark"
          >
            {submitting ? <Spinner size={14} className="border-white border-t-transparent" /> : <Send size={14} />}
          </button>
        </form>
      )}
    </div>
  );
}
