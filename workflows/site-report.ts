import { performSiteReport } from '@/lib/site-report';

export async function siteReportInCloud(companyId: string, taskId: string) {
  'use workflow';
  await build(companyId, taskId);
}
async function build(companyId: string, taskId: string) {
  'use step';
  await performSiteReport(companyId, taskId);
}
