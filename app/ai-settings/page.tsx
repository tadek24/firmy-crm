import Link from 'next/link';
import { GET } from '../api/ai/diagnostics/route';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export default async function AiSettings() {
  const response=await GET();
  const data=await response.json();
  return <main className="settings-page">
    <Link href="/" className="back-link">← Wróć do CRM</Link>
    <p className="eyebrow">AGENT AI</p>
    <h1>Połączenie z Gemini (darmowy plan)</h1>
    <p className="muted">Sprawdzenie odczytuje listę modeli i nie uruchamia analizy. Agent korzysta wyłącznie z darmowego planu Gemini API — CRM nie łączy się z żadnym płatnym dostawcą AI.</p>
    {response.status!==200 ? <p className="feedback error" role="alert">{data.error || 'Brak dostępu do ustawień.'}</p> : !data.configured ? <div className="feedback"><div>
      <p><strong>Agent nie jest jeszcze skonfigurowany.</strong></p>
      <ol>
        <li>Wejdź na <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey ↗</a> i utwórz klucz API w projekcie <strong>bez</strong> podpiętych rozliczeń (Free tier).</li>
        <li>W Vercel → Settings → Environment Variables dodaj <code>GEMINI_API_KEY</code> (tylko Production) oraz <code>CRM_GEMINI_FREE_TIER_CONFIRMED=true</code>.</li>
        <li>Wykonaj Redeploy.</li>
      </ol></div></div> : <>
      <p className={data.listStatus===200 ? 'feedback' : 'feedback error'}>Odpowiedź Gemini: {data.listStatus}. {data.keyRejected ? 'Klucz został odrzucony.' : data.listStatus===200 ? 'Klucz działa.' : 'Nie udało się potwierdzić połączenia.'}</p>
      <p>Wybrany model: <strong>{data.model}</strong>. {data.available===true ? 'Model jest dostępny.' : data.available===false ? 'Model nie znajduje się na liście dostępnych modeli.' : 'Lista modeli jest niepełna.'}</p>
      <p className="muted small">Darmowy plan ma limity zapytań na minutę i na dzień (sprawdzisz je w AI Studio). Na darmowym planie Google może wykorzystywać treść zapytań do ulepszania swoich produktów — wysyłamy tylko publiczne dane z rejestru, bez notatek i kontaktów.</p>
      <details><summary>Modele dostępne dla tego klucza</summary><ul>{data.models.map((model:string)=><li key={model}>{model}</li>)}</ul></details>
    </>}
  </main>;
}
