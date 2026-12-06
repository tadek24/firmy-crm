import { authenticated } from '@/lib/auth';
import { CrmApp } from '@/components/crm-app';
import { Login } from '@/components/login';
import { ServiceProblem } from '@/components/service-problem';
import { DatabaseError } from '@/lib/database';
import { RegistryError } from '@/lib/registries';
export const dynamic = 'force-dynamic';
async function sessionState(): Promise<{ signedIn: boolean; problem?: string }> {
  try { return { signedIn: await authenticated() }; }
  catch (error) {
    // A paused database or missing configuration must not end in a blank framework error page.
    if (error instanceof DatabaseError || error instanceof RegistryError) return { signedIn: false, problem: error.message };
    throw error;
  }
}
export default async function Page() {
  const state = await sessionState();
  if (state.problem) return <ServiceProblem message={state.problem}/>;
  return state.signedIn ? <CrmApp/> : <Login/>;
}
