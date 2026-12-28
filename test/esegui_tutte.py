# Esegue tutte le prove di Kaizen Docs. Serve: node, python3 con playwright, e "npm i" nella cartella test.
import subprocess,sys,os
QUI=os.path.dirname(os.path.abspath(__file__));ko=[]
for cmd in [['node',os.path.join(QUI,'prova_database.mjs')],[sys.executable,os.path.join(QUI,'prova_app.py')],['node',os.path.join(QUI,'prova_reparti.mjs')],[sys.executable,os.path.join(QUI,'prova_email.py')]]:
    print('==',os.path.basename(cmd[1]));r=subprocess.run(cmd)
    if r.returncode: ko.append(os.path.basename(cmd[1]))
print('RISULTATO:','tutte le prove passate ✅' if not ko else 'prove fallite: '+', '.join(ko));sys.exit(1 if ko else 0)
