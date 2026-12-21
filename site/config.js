/* Configurazione — l'unico file da modificare dopo aver creato il progetto Supabase.
   La "publishable key" è pubblica per natura: i contenuti sono protetti dalle regole (RLS) del database. */
window.MANUALE_CONFIG = {
  SUPABASE_URL: 'https://xfjwdjbfovpzmmotedoi.supabase.co',
  SUPABASE_KEY: 'sb_publishable_f81ZydQFBMcYAi0efhiREg_nYP4vPPz',
  ACCESSO: 'codice',            // 'codice' = numero + codice comune (deciso in Gestione); 'sms' = codice via SMS/WhatsApp (richiede Twilio)
  CANALE_CODICE: 'sms',          // 'sms' oppure 'whatsapp' (WhatsApp richiede un mittente approvato su Twilio)
  PREFISSO: '+39',
  NOME_AZIENDA: 'The Gustibus',
  PRODOTTO: 'Kaizen Docs',
  TITOLO: 'Manuale Operativo',
  DEMO: false
};
