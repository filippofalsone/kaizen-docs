/* Configurazione (database di prova; lo zip di produzione lo sostituisce con quello della App Kaizen)
    — l'unico file da modificare dopo aver creato il progetto Supabase.
   La "publishable key" è pubblica per natura: i contenuti sono protetti dalle regole (RLS) del database. */
window.MANUALE_CONFIG = {
  SUPABASE_URL: 'https://xfjwdjbfovpzmmotedoi.supabase.co',
  SUPABASE_KEY: 'sb_publishable_f81ZydQFBMcYAi0efhiREg_nYP4vPPz',
  ACCESSO: 'email',             // 'email' = email e password, stesso account della App Kaizen (dalla 2.0); 'codice' = numero + codice comune (1.x); 'sms' = codice via SMS (richiede Twilio)
  CANALE_CODICE: 'sms',          // 'sms' oppure 'whatsapp' (WhatsApp richiede un mittente approvato su Twilio)
  PREFISSO: '+39',
  NOME_AZIENDA: 'The Gustibus',
  PRODOTTO: 'Kaizen Docs',
  TITOLO: 'Manuale Operativo',
  DEMO: false
};
