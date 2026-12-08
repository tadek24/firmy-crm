"use client";
import { useEffect } from 'react';
import { Printer } from 'lucide-react';

export function PrintBar({ title }: { title: string }) {
  // The document title becomes the suggested PDF file name.
  useEffect(() => { document.title = title; }, [title]);
  return <div className="report-toolbar">
    <span>Podgląd wydruku A4. W oknie drukowania wybierz <strong>Zapisz jako PDF</strong>.</span>
    <button type="button" className="primary" onClick={() => window.print()}><Printer size={15}/> Drukuj / zapisz PDF</button>
  </div>;
}
