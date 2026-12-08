"use client";
import { useEffect, useState } from 'react';
import { CalendarClock, Download, Filter } from 'lucide-react';
import type { Company } from '@/lib/types';
import { startVisiblePolling } from '@/lib/visible-polling';

type Entry = { companyId: string; dueAt: string; action: string; person: string; name: string; city: string; status: string; assignee: string };
type Board = { today: string; agenda: Entry[]; funnel: { status: string; count: number }[] };
const pipeline = ['Do kontaktu', 'Kontakt wykonany', 'Zainteresowany', 'Oferta wysłana', 'Negocjacje', 'Klient'];

// "Na dziś" agenda and the sales funnel shown above the company list.
export function SalesBoard({ admin, refreshKey, onOpen, onFilter }: { admin: boolean; refreshKey: number; onOpen: (company: Company) => void; onFilter: (status: string) => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [mine, setMine] = useState(true); const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => { const bump = () => setTick(value => value + 1); window.addEventListener('crm:followups', bump); return () => window.removeEventListener('crm:followups', bump); }, []);
  useEffect(() => {
    let off = false;
    const stop = startVisiblePolling(async () => {
      try { const r = await fetch(`/api/sales?mine=${mine ? 1 : 0}`, { cache: 'no-store' }); const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Nie można wczytać zadań.'); if (!off) { setBoard(d); setError(''); } return 60000; }
      catch (e) { if (!off) setError((e as Error).message); return null; }
    });
    return () => { off = true; stop(); };
  }, [mine, refreshKey, tick]);
  async function open(id: string) {
    const response = await fetch(`/api/sales/company?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (response.ok) onOpen((await response.json()).company);
  }
  if (error) return <p className="feedback error">{error}</p>;
  if (!board) return null;
  const overdue = board.agenda.filter(e => e.dueAt < board.today), due = board.agenda.filter(e => e.dueAt === board.today), soon = board.agenda.filter(e => e.dueAt > board.today);
  const max = Math.max(1, ...board.funnel.filter(f => pipeline.includes(f.status)).map(f => f.count));
  const contacted = board.funnel.filter(f => pipeline.slice(1).includes(f.status)).reduce((s, f) => s + f.count, 0);
  const won = board.funnel.find(f => f.status === 'Klient')?.count || 0;
  const group = (title: string, list: Entry[], tone: string) => list.length > 0 && <div className={`agenda-group ${tone}`}><h4>{title} <small>{list.length}</small></h4>{list.map(e => <button key={e.companyId} className="agenda-item" onClick={() => void open(e.companyId)}><strong>{e.name}</strong><span>{e.action}</span><small>{new Date(e.dueAt + 'T12:00:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })} · {e.city || '—'} · {e.status}{e.assignee ? ` · ${e.assignee}` : ''}</small></button>)}</div>;
  return <div className="sales-board">
    <section className="sales-panel">
      <div className="sales-panel-head"><CalendarClock size={17}/><h3>Zadania na dziś</h3><label className="sales-toggle"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)}/> tylko moje</label></div>
      {!board.agenda.length ? <p className="muted small">Brak zaplanowanych kontaktów na najbliższy tydzień. Ustaw przypomnienie w karcie firmy.</p> : <>{group('Zaległe', overdue, 'overdue')}{group('Dziś', due, 'today')}{group('Najbliższe 7 dni', soon, 'soon')}</>}
    </section>
    <section className="sales-panel">
      <div className="sales-panel-head"><Filter size={17}/><h3>Lejek sprzedaży</h3>{admin && <a className="sales-export" href="/api/export"><Download size={14}/> Eksport CSV</a>}</div>
      <div className="funnel">{board.funnel.filter(f => pipeline.includes(f.status)).map(f => <button key={f.status} className="funnel-row" title={`Pokaż firmy: ${f.status}`} onClick={() => onFilter(f.status)}><span>{f.status}</span><span className="funnel-bar"><i style={{ width: `${Math.max(2, (f.count / max) * 100)}%` }}/></span><b>{f.count.toLocaleString('pl-PL')}</b></button>)}</div>
      <p className="muted small">Skuteczność: {contacted ? `${Math.round((won / contacted) * 100)}% firm po kontakcie zostało klientami` : 'pojawi się po pierwszych kontaktach'}. Kliknij etap, aby zobaczyć firmy.</p>
    </section>
  </div>;
}
