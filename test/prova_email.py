# Prova di Kaizen Docs 2.0: accesso con email, primo accesso con password provvisoria,
# chi vede cosa per reparto, Gestione (collaboratori con reparto, reparti dei manuali). Dati inventati.
import sys,os,subprocess,json
from playwright.sync_api import sync_playwright
QUI=os.path.dirname(os.path.abspath(__file__));PORTA=8796
srv=subprocess.Popen(['node',os.path.join(QUI,'server_email.mjs')],env={**os.environ,'PORTA':str(PORTA)},stdout=subprocess.PIPE,text=True)
if 'pronto' not in srv.stdout.readline(): print('server di prova non partito');sys.exit(1)
URL=f'http://localhost:{PORTA}/';ko=[]
def ok(c,m):
    print(' ','✓' if c else '✗',m)
    if not c: ko.append(m)
def entra(pg,em,pw):
    pg.goto(URL);pg.wait_for_selector('#em',timeout=15000);pg.fill('#em',em);pg.fill('#pw',pw);pg.click('#go')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    def nuova():
        ctx=b.new_context(viewport={'width':390,'height':844});pg=ctx.new_page();err=[];pg.on('pageerror',lambda e:err.append(str(e)));return ctx,pg,err
    # 1. password sbagliata
    ctx,pg,err=nuova();entra(pg,'ciro@prova.it','sbagliata');pg.wait_for_selector('.err',timeout=10000)
    ok('Email o password non corretti' in pg.inner_text('.err'),'password sbagliata: messaggio in italiano')
    # 2. Ciro (Cucina, C nella Matrice): manuale di cucina intero, dell'altro solo le parti comuni
    pg.fill('#pw','Prova12345');pg.click('#go');pg.wait_for_selector('.man-card',timeout=15000)
    t=pg.inner_text('.man-list')
    ok(pg.locator('.man-card').count()==2 and 'Solo le parti comuni a tutti' in t,'Ciro vede 2 manuali, uno solo per le parti comuni')
    pg.goto(URL+'#/cerca/allergeni');pg.wait_for_selector('.result',timeout=10000)
    ok(pg.locator('.result').count()==5,'la ricerca di Ciro trova 3 sezioni di cucina + 2 comuni (non le riservate)')
    pg.goto(URL+'#/m/1');pg.wait_for_timeout(400)
    ok('vedi solo le parti comuni a tutti' in pg.inner_text('#main'),'nel manuale non suo compare l\'avviso')
    ok('ciro@prova.it' in pg.evaluate("document.getElementById('wm').style.backgroundImage") or pg.evaluate("!!document.getElementById('wm').classList.contains('on')"),'filigrana attiva')
    pg.goto(URL+'#/gestione');pg.wait_for_timeout(500)
    ok(pg.locator('#addF').count()==0,'Ciro non entra in Gestione')
    pg.click('#userBtn');ok('ciro@prova.it' in pg.inner_text('#userMenu'),'nel profilo c\'è l\'email');pg.click('#logout');pg.wait_for_selector('#em',timeout=10000)
    ok(pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('kdocs-cache')).length")==0,'uscendo la copia salvata viene cancellata')
    ok(not err,'Ciro: nessun errore '+' | '.join(err[:2]));ctx.close()
    # 2b. prova e produzione sullo stesso sito: la copia salvata e la sessione di un altro database non si usano
    ctx,pg,err=nuova();pg.goto(URL);pg.wait_for_selector('#em',timeout=15000)
    pg.evaluate("""localStorage.setItem('kdocs-cache',JSON.stringify({v:1,dati:{me:{nome:'Altro database',email:'x@y.it'},manuali:[{id:9,titolo:'Manuale di un altro database'}],revisioni:[],sezioni:[]}}));
      localStorage.setItem('kdocs-cache-altroprogetto',JSON.stringify({v:1,dati:{me:{nome:'Altro database',email:'x@y.it'},manuali:[{id:9,titolo:'Manuale di un altro database'}],revisioni:[],sezioni:[]}}));
      localStorage.setItem('kdocs-auth',JSON.stringify({access_token:'a.b.c',refresh_token:'r-x@y.it',expires_at:9999999999,user:{id:'x',email:'x@y.it'}}))""")
    pg.reload();pg.wait_for_timeout(1500)
    ok(pg.locator('#em').count()==1 and 'altro database' not in pg.inner_text('body'),'sessione e copia di un altro database (prova/produzione) ignorate: chiede l\'accesso')
    ok(pg.evaluate("localStorage.getItem('kdocs-cache')") is None,'i vecchi nomi della 2.0.0 vengono cancellati')
    entra(pg,'ciro@prova.it','Prova12345');pg.wait_for_selector('.man-card',timeout=15000)
    ok(pg.evaluate("!!localStorage.getItem('kdocs-cache-localhost') && !!localStorage.getItem('sb-localhost-auth-token')"),'sessione (la stessa della App Kaizen) e copia salvate con il nome del database')
    pg.click('#userBtn');ok(pg.locator('#userMenu a[href="../"]').count()==1,'nel profilo c\'è «Torna alla App Kaizen»')
    # la App Kaizen e i manuali condividono l'accesso: con la sessione già presente si entra senza email e password
    ses=pg.evaluate("localStorage.getItem('sb-localhost-auth-token')");ctx.close()
    ctx,pg,err=nuova();ctx.add_init_script("localStorage.getItem('sb-localhost-auth-token')||localStorage.setItem('sb-localhost-auth-token',"+json.dumps(ses)+")")
    pg.goto(URL);pg.wait_for_selector('.man-card',timeout=15000)
    ok(pg.locator('#em').count()==0,'arrivando dalla App Kaizen (stessa sessione) entra senza autenticarsi')
    ctx.close()
    # 3. Elsa, fuori dal Kaizen, primo accesso con la password provvisoria
    ctx,pg,err=nuova();entra(pg,'Elsa@Prova.it','Provvisoria1');pg.wait_for_selector('#np',timeout=10000)
    ok('Scegli la tua password' in pg.inner_text('#app'),'primo accesso: chiede la password personale')
    pg.fill('#np','corta');pg.fill('#np2','corta');pg.click('#go');pg.wait_for_selector('.err')
    ok('10 caratteri' in pg.inner_text('.err'),'password troppo corta rifiutata')
    pg.fill('#np','Provvisoria1');pg.fill('#np2','Provvisoria1');pg.click('#go')
    try: pg.wait_for_function("(document.querySelector('.err')||{}).textContent&&!/10 caratteri/.test(document.querySelector('.err').textContent)",timeout=10000)
    except Exception: pass
    ok('diversa' in pg.inner_text('.err'),'non si può tenere la password provvisoria')
    pg.fill('#np','MiaPassword2027');pg.fill('#np2','MiaPassword2027');pg.click('#go');pg.wait_for_selector('#main',timeout=15000);pg.wait_for_timeout(400)
    t=pg.inner_text('#main')
    ok('Manuale Operativo Unico' in t and 'Manuale di reparto' not in t,'Elsa (reparto Sala) vede solo il suo manuale')
    pg.click('#userBtn');pg.click('#logout');pg.wait_for_selector('#em')
    entra(pg,'elsa@prova.it','MiaPassword2027');pg.wait_for_selector('#main',timeout=15000)
    ok(pg.locator('#np').count()==0,'al secondo accesso entra direttamente')
    ok(not err,'Elsa: nessun errore '+' | '.join(err[:2]));ctx.close()
    # 4. Ada, amministratrice della App Kaizen: Gestione
    ctx,pg,err=nuova();ctx.set_default_timeout(15000);entra(pg,'ada@prova.it','Prova12345');pg.wait_for_selector('.man-card')
    pg.wait_for_timeout(800);ok('da revisionare' in pg.inner_text('body'),'all\'amministratore compare l\'avviso dei documenti da revisionare')
    pg.goto(URL+'#/gestione');pg.wait_for_selector('.admin-t')
    t=pg.inner_text('#tabBody')
    ok('Rino Ref' in t and 'referente' in t and 'Elsa Esterna' in t and 'App Kaizen' in t,'Gestione: persone del Kaizen e esterni, con il livello')
    pg.fill('#aN','Ugo Nuovo');pg.fill('#aE','ugo@prova.it');pg.select_option('#aRep','Cucina e produzione');pg.click('#addF button');pg.wait_for_timeout(800)
    ok('ugo@prova.it' in pg.inner_text('#tabBody'),'aggiunto un collaboratore con email e reparto')
    sel=pg.locator('tr:has-text("Elsa Esterna") select');sel.select_option('Cucina e produzione');pg.wait_for_timeout(600)
    ok('Reparto salvato' in pg.inner_text('body'),'reparto cambiato dalla tabella')
    pg.click('.tabs button[data-t="rep"]');pg.wait_for_selector('.rep-man')
    ok(pg.locator('.rep-man').count()==2 and pg.locator('.rep-man >> nth=0').locator('[data-parte="p1"]').is_checked(),'Reparti dei manuali: due manuali, «Chi siamo» comune')
    box=pg.locator('.rep-man >> nth=1');box.locator('[data-area="Sala"]').check();box.locator('[data-salva]').click();pg.wait_for_timeout(600)
    ok('salvati' in pg.inner_text('body'),'reparti del manuale salvati')
    ok(pg.locator('.tabs button[data-t="cod"]').count()==0,'niente più «Codice di accesso»')
    # 2.2: documenti da revisionare (proposti dal responsabile alla chiusura di una storia)
    pg.click('.tabs button[data-t="riv"]');pg.wait_for_selector('.riv')
    ok(pg.locator('.riv').count()==2 and 'ST-7' in pg.inner_text('#tabBody') and 'Ciro Cuoco' in pg.inner_text('#tabBody'),'Da revisionare: due PDF con storia e responsabile')
    ok('(2)' in pg.inner_text('.tabs button[data-t="riv"]'),'la scheda mostra quanti sono')
    pg.locator('.riv >> nth=1').locator('[data-apri]').click();pg.wait_for_selector('.viewer canvas',timeout=15000)
    ok('da revisionare' in pg.inner_text('.viewer .v-bar') and pg.locator('#vPrint').count()==0,'il PDF si apre per la revisione (senza stampa)')
    pg.click('#vClose')
    box=pg.locator('[data-riv]').filter(has=pg.locator('b',has_text='Check-list di chiusura'));box.locator('[data-ok]').click();pg.locator('.modal [data-a="1"]').click();pg.wait_for_timeout(1000)
    ok(pg.locator('.riv').count()==1 and 'pubblicato' in pg.inner_text('#tabBody'),'validato e pubblicato: passa tra i già decisi')
    pg.click('.tabs button[data-t="att"]');pg.wait_for_timeout(800)
    ok('Check-list di chiusura' in pg.inner_text('#tabBody'),'il documento è tra le schede')
    pg.click('.tabs button[data-t="riv"]');pg.wait_for_selector('.riv')
    pg.locator('.riv [data-no]').click();pg.locator('.riv [data-k="nota"]').fill('Manca la data di revisione');pg.locator('.riv [data-nok]').click();pg.wait_for_timeout(900)
    ok(pg.locator('.riv').count()==0 and 'rimandato' in pg.inner_text('#tabBody') and 'Manca la data' in pg.inner_text('#tabBody'),'rimandato indietro con la nota')
    ok(not err,'Ada: nessun errore '+' | '.join(err[:2]));ctx.close()
    # 5. Elsa ora è in Cucina: vede il manuale di reparto
    ctx,pg,err=nuova();entra(pg,'elsa@prova.it','MiaPassword2027');pg.wait_for_selector('.man-card',timeout=15000)
    ok(pg.locator('.man-card').count()==2,'Elsa spostata in Cucina: ora vede anche il manuale di reparto')
    ok(pg.evaluate("document.documentElement.scrollWidth<=innerWidth+2"),'niente pagina più larga del telefono');ctx.close()
    b.close()
srv.terminate()
print('ERRORI',ko);sys.exit(1 if ko else 0)
