import { authenticated } from '@/lib/auth';
import { getCompany } from '@/lib/store';
import { siteReportStatus } from '@/lib/site-report';
import { ReportDocument } from '@/components/report-document';
import { PrintBar } from '@/components/print-bar';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Stand-alone A4 page with only the report, so "Save as PDF" has no app chrome and no blank pages.
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await authenticated())) return <main className="report-page"><p className="rd-note">Zaloguj się w CRM, aby zobaczyć raport.</p></main>;
  const id = (await params).id;
  const [company, task] = await Promise.all([getCompany(id), siteReportStatus(id)]);
  if (!company || task?.state !== 'completed' || !task.report) return <main className="report-page"><p className="rd-note">Raport dla tej firmy nie jest jeszcze gotowy. Wygeneruj go w CRM.</p></main>;
  // thead/tfoot spacers repeat on every printed page, giving top and bottom margins while @page margin:0 hides the browser's URL/date header.
  return <main className="report-page"><PrintBar title={`Raport – ${company.name}`}/>
    <table className="print-frame"><thead><tr><td><div className="print-space"/></td></tr></thead>
      <tbody><tr><td><ReportDocument company={company} report={task.report}/></td></tr></tbody>
      <tfoot><tr><td><div className="print-space"/></td></tr></tfoot></table>
  </main>;
}
