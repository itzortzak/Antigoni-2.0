"""Build standalone HTML from the modular sources and the matching reviewed question bank."""
import base64, pathlib, re, sys, json, hashlib
root=pathlib.Path(__file__).resolve().parent
bank=root/'data/questions.json'; rules=root/'data/game-rules.json'
raw=bank.read_bytes(); cfg=json.loads(rules.read_bytes()); assert hashlib.sha256(raw).hexdigest()==cfg['bank']['sha256']
html=(root/'index.html').read_text(encoding='utf-8')
css=(root/'assets/app.css').read_text(encoding='utf-8')
engine=(root/'src/engine.mjs').read_text(encoding='utf-8')
app=(root/'src/app.mjs').read_text(encoding='utf-8')
engine=re.sub(r'^export ', '',engine,flags=re.M)
app=re.sub(r'^import .*?;\n', '',app,count=1,flags=re.M)
html=html.replace('<link rel="stylesheet" href="./assets/app.css">','<style>\n'+css+'\n</style>')
scripts=[]
for ident,payload in [('embedded-rules',rules.read_bytes()),('embedded-bank',raw)]:
    scripts.append('<script type="application/octet-stream" id="'+ident+'">'+base64.b64encode(payload).decode('ascii')+'</script>')
scripts.append('<script>\n'+(engine+'\n'+app).replace('</script','<\\/script')+'\n</script>')
html=html.replace('<script type="module" src="./src/app.mjs"></script>','\n'.join(scripts))
out=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else root/'Antigoni_2.0_v1.0.2-rc.2.html'
out.write_text(html,encoding='utf-8')
print(out, out.stat().st_size)
