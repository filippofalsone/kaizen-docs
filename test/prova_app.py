# Prova dell'app Kaizen Docs (1.3.0) contro il server di prova (database vero in memoria, dati inventati).
# Uso: avviare  node test/server_prova.mjs  (PORTA=8792 RITARDO_MS=300) e poi  python3 test/prova_app.py http://localhost:8792/
import sys,os,json,time,urllib.request,subprocess
from playwright.sync_api import sync_playwright
QUI=os.path.dirname(os.path.abspath(__file__))
# il server di prova parte da solo, con un database nuovo e una rete lenta simulata
PORTA=8795
srv=subprocess.Popen(['node',os.path.join(QUI,'server_prova.mjs')],env={**os.environ,'PORTA':str(PORTA),'RITARDO_MS':'300'},stdout=subprocess.PIPE,text=True)
if 'pronto' not in srv.stdout.readline(): print('server di prova non partito');sys.exit(1)
URL=f'http://localhost:{PORTA}/'
ko=[]
def ok(c,m):
    print(' ','✓' if c else '✗',m)
    if not c: ko.append(m)
def rpc(fn,args):
    r=urllib.request.Request(URL+'rest/v1/rpc/'+fn,data=json.dumps(args).encode(),headers={'content-type':'application/json'})
    return json.loads(urllib.request.urlopen(r).read())
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for nome,tel,adm in [('collaboratore','333 000 0002',False),('amministratore','333 000 0001',True)]:
        print(nome)
        ctx=b.new_context(viewport={'width':390,'height':844});pg=ctx.new_page();err=[]
        pg.on('pageerror',lambda e:err.append(str(e)))
        pg.goto(URL);pg.wait_for_selector('#ph',timeout=15000)
        pg.fill('#ph',tel);pg.fill('#code','cambiami');pg.click('#go')
        vista_attesa=False
        for _ in range(40):
            if pg.locator('.boot').count(): vista_attesa=True;break
            if pg.locator('.man-card').count(): break
            pg.wait_for_timeout(25)
        ok(vista_attesa,'dopo l\'accesso compare "Apro i manuali…" (non una pagina vuota)')
        pg.wait_for_selector('.man-card',timeout=15000)
        ok(pg.locator('.man-card').count()==3,'tre manuali in home')
        cache=pg.evaluate("JSON.parse(localStorage.getItem('kdocs-cache')||'null')")
        ok(cache and len(cache['dati']['sezioni'])==(75 if adm else 72) and all('testo' not in s for s in cache['dati']['sezioni']),'copia salvata senza testo doppio')
        pg.click('.man-card >> nth=1');pg.wait_for_timeout(300)
        ok('Manuale di reparto' in pg.inner_text('#main'),'si apre il secondo manuale')
        pg.goto(URL+'#/cerca/abbattimento');pg.wait_for_selector('.result',timeout=15000)
        ok(pg.locator('.result').count()==(75 if adm else 72),'la ricerca trova le sezioni giuste')
        pg.goto(URL+'#/cerca/Chiave');pg.wait_for_timeout(1500)
        ok((pg.locator('.result').count()>0)==adm,'sezioni riservate solo agli amministratori')
        ok(pg.evaluate("document.documentElement.scrollWidth<=innerWidth+2"),'niente pagina più larga del telefono')
        # rete assente: resta la copia salvata
        ctx.route('**/rest/v1/rpc/**',lambda r:r.abort())
        pg.goto(URL+'?offline=1');pg.wait_for_selector('.man-card',timeout=15000);pg.wait_for_timeout(800)
        ok(pg.locator('.toast').count()>0 and 'copia salvata' in pg.inner_text('body'),'senza rete si vede la copia salvata con un avviso')
        ctx.unroute('**/rest/v1/rpc/**')
        if adm:
            tok=pg.evaluate("localStorage.getItem('manuale-gustibus-token')")
            parti=[{'id':'p1','num':'1','title':'Parte 1 – Sala'}]
            sz=[{'ordine':1,'sez_id':'nuova','parte_id':'p1','numero':'1.1','titolo':'Procedura nuovissima','intro':False,'sub':[],'html':'<p>Novità di prova</p>','testo':'Novità di prova'}]
            rpc('man_adm_pubblica_in',{'p_token':tok,'p_manuale':1,'p_codice':'1.1','p_data':'21 dicembre 2026','p_note':'nuova','p_parti':parti,'p_sezioni':sz})
            pg.goto(URL+'?nuova=1');pg.wait_for_selector('.man-card',timeout=15000);pg.wait_for_timeout(1500)
            ok('Rev. 1.1' in pg.inner_text('.man-list'),'una revisione nuova compare da sola dopo il controllo in silenzio')
        pg.click('#userBtn');pg.click('#logout');pg.wait_for_selector('#ph',timeout=10000)
        ok(pg.evaluate("localStorage.getItem('kdocs-cache')") is None,'uscendo la copia salvata viene cancellata')
        ok(not err,'nessun errore nella pagina '+' | '.join(err[:2]))
        ctx.close()
    b.close()
srv.terminate()
print('ERRORI',ko);sys.exit(1 if ko else 0)
