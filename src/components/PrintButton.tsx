"use client";

export function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="rounded border border-grid bg-surface px-4 py-2 text-sm hover:bg-page"
      title="Opens your browser's print window. Choose 'Save as PDF' to get a file."
    >
      Print or save as PDF
    </button>
  );
}
