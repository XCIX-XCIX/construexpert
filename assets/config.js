/* ConstruExpert · configuração do site comercial (página do Relatório de Mercado).
   Passo a passo completo em docs/SITE-COMERCIAL.md.

   SUPABASE_URL      → Supabase > Project Settings > API > Project URL (ex.: https://abcdefgh.supabase.co)
   SUPABASE_ANON_KEY → Supabase > Project Settings > API > chave "anon public".
                       NUNCA cole aqui a chave service_role: este arquivo é público.
   Com os dois campos vazios o site funciona normalmente: o download é liberado
   e o lead só aparece no console do navegador (nada é gravado).

   PDFS → endereço do PDF de cada edição (chave = "AAAA-MM").
          Caminho relativo à pasta relatorio/ (ex.: "pdf/construexpert-relatorio-2026-11.pdf")
          ou endereço completo, por exemplo um bucket público do Supabase Storage:
          "https://abcdefgh.supabase.co/storage/v1/object/public/relatorios/construexpert-relatorio-2026-11.pdf".
          Se a edição não estiver aqui, vale o campo "pdf" de relatorio/edicoes.json. */
window.CE_CONFIG = {
  SUPABASE_URL: "https://tassxxolhdgziyeusdmf.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRhc3N4eG9saGRneml5ZXVzZG1mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyMzgyOTIsImV4cCI6MjExMTgxNDI5Mn0.K4AqHHStWLkHAdHrV6sWE3AVW3YIOEgm29EFij8rQuo",
  TABELA_LEADS: "leads",
  /* Escola: endereço das funções (padrão: SUPABASE_URL + "/functions/v1") e players de vídeo aceitos. */
  FUNCOES_URL: "",
  VIDEO_HOSTS: ["youtube-nocookie.com", "pandavideo.com.br", "tv.pandavideo.com.br", "iframe.mediadelivery.net", "player.mediadelivery.net"],
  PDFS: {
    "2026-12": "pdf/construexpert-relatorio-2026-12.pdf",
    "2026-11": "pdf/construexpert-relatorio-2026-11.pdf"
  },
  LINKS: {
    newsletter: "https://construexpert.substack.com/subscribe",
    grupo_whatsapp: "https://chat.whatsapp.com/HiWnnU9bLOwJQwbIWMs6zj",
    whatsapp_comercial: "https://wa.me/5551999713119",
    escola: "../escola/"
  }
};
