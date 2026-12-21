# Misura il tempo di apertura di Kaizen Docs con una rete lenta simulata (ritardo per ogni richiesta al database).
# Uso: python3 test/misura_apertura.py URL   (il server di prova deve essere avviato)
import sys,time,json,urllib.request
from playwright.sync_api import sync_playwright
URL=sys.argv[1]
def conta(): return int(urllib.request.urlopen(URL+'__conta').read())
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':390,'height':844});err=[]
    pg.on('pageerror',lambda e:err.append(str(e)))
    pg.goto(URL);pg.wait_for_selector('#ph',timeout=15000)
    pg.fill('#ph','333 000 0002');pg.fill('#code','cambiami');pg.click('#go')
    pg.wait_for_selector('.man-card',timeout=30000)
    out={}
    for giro in ['senza copia salvata','con copia salvata']:
        if giro=='senza copia salvata': pg.evaluate("localStorage.removeItem('kdocs-cache')")
        urllib.request.urlopen(URL+'__azzera').read()
        t=time.time();pg.goto(URL+'?x='+str(t));pg.wait_for_selector('.man-card',timeout=30000)
        out[giro]={'secondi':round(time.time()-t,2),'richieste_db':conta()}
        pg.wait_for_timeout(2500); out[giro]['richieste_db_totali']=conta()
    # ricerca funziona
    pg.fill('#q','abbattimento');pg.wait_for_timeout(600)
    out['risultati_ricerca']=pg.locator('.result').count()
    out['errori']=err
    print(json.dumps(out,ensure_ascii=False))
    b.close()
