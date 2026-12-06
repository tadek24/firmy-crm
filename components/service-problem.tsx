import Link from 'next/link';
import { DatabaseZap } from 'lucide-react';
export function ServiceProblem({ message }: { message: string }) {
  return <main className="auth-shell"><section className="auth-card">
    <div className="auth-brand"><span className="brand-mark">F</span> Firmy CRM</div>
    <div className="service-icon"><DatabaseZap size={28}/></div>
    <h1>CRM chwilowo nie działa</h1>
    <p className="feedback error" role="alert">{message}</p>
    <p className="muted small">Szczegóły stanu: <a href="/api/health">/api/health</a>. Po usunięciu przyczyny odśwież stronę.</p>
    <Link className="primary button-link" href="/">Odśwież</Link>
  </section></main>;
}
