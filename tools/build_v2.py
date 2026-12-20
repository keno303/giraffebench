"""Generate the static Waterhole pages from reviewed pi / OpenCode runs."""
import argparse
import csv
import hashlib
import math
import hmac
import secrets
import html
import json
import re
import shutil
from pathlib import Path

import version_assets

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'v2'
PROMPT = (OUT / 'prompt.txt').read_text().strip()
HARNESSES = {'pi': 'pi', 'oc': 'OpenCode'}
PAGES = {'de': ('de.html', 'duell.html', 'methodik.html', 'rangliste'),
         'en': ('index.html', 'duel.html', 'methodology.html', 'ranking')}
# Since 20 Dec 2026 the 1.0 galleries live at v1.html / v1-de.html; index.html and de.html in the root forward to 2.0.
CLASSIC = {'de': 'v1-de.html', 'en': 'v1.html'}


def unclassic(text):
    # Markup copied from a 1.0 page must point at the 2.0 gallery again.
    return text.replace('v1-de.html', 'de.html').replace('v1.html', 'index.html')
esc = lambda value: html.escape(str(value), quote=True)


# Private name filter, kept outside the repository (one lowercase substring per line).
_EXCL = Path.home() / '.config/giraffebench/exclude.txt'
PRIVATE_EXCLUDE = [l.strip().lower() for l in _EXCL.read_text().splitlines() if l.strip()] if _EXCL.is_file() else []

def tsv(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        yield from csv.DictReader(f, delimiter='\t')


def review_sheet(batch):
    runner = batch / '_runner'
    if (runner/'prompt.txt').read_text().strip() != PROMPT:
        raise ValueError('Batch prompt differs from v2/prompt.txt')
    sheet = runner/'review.tsv'
    fields = ['folder','status','name','model','open','extreme']
    known = set()
    if sheet.exists():
        with sheet.open(encoding='utf-8-sig') as f:
            header = f.readline().strip().split('\t')
            # Keep older TSVs appendable without reading or rewriting their extra columns.
            if header[:len(fields)] != fields:
                raise ValueError('Unexpected review.tsv header')
            fields = header
        known = {r['folder'] for r in tsv(sheet)}
    with sheet.open('a', newline='') as f:
        writer=csv.DictWriter(f, fieldnames=fields, delimiter='\t')
        if not f.tell():
            writer.writeheader()
        for r in tsv(runner/'results.tsv'):
            if r['harness'] in HARNESSES and r['folder'] not in known:
                writer.writerow(dict(folder=r['folder']))
                known.add(r['folder'])


def initial_runs():
    """Reviewed public metadata only. The original runner directory stays private."""
    data = json.loads((ROOT/'tools/waterhole-runs.json').read_text())
    if data['prompt_sha256'] != hashlib.sha256((OUT/'prompt.txt').read_bytes()).hexdigest():
        raise ValueError('Initial runs belong to a different prompt')
    for r in data['runs']:
        folder = r['folder']
        stem, h = folder.rsplit('-', 1)
        if h not in HARNESSES or h != r['h'] or not (OUT/'g'/folder/'index.html').is_file():
            raise ValueError(f'Invalid initial run: {folder}')
        yield dict(r, stem=stem, name=f"{r['model']} ({r['quant']})",
                   sec=sum(r['seconds']), cloud=False, open=True, x=False, ok=True)


def collect(batch):
    if not batch:
        return []
    runner = batch / '_runner'
    if (runner / 'prompt.txt').read_text().strip() != PROMPT:
        raise ValueError('Batch prompt differs from v2/prompt.txt')
    selected = {}
    for item in tsv(runner / 'review.tsv'):
        if not item['status']:
            continue
        key = item['folder']
        if key in selected or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.+-]*-(pi|oc)', key):
            raise ValueError(f'Invalid or duplicate folder: {key}')
        if item['status'] not in ('ok', 'fail'):
            raise ValueError(f'Invalid review: {key}')
        selected[key] = item
    runs = []
    for row in tsv(runner / 'results.tsv'):
        key = row['folder']
        if key not in selected:
            continue
        item = selected[key]
        if item['open'] not in ('','0','1') or item['extreme'] not in ('','0','1'):
            raise ValueError(f'Invalid model flags: {key}')
        h = row['harness']
        if h not in HARNESSES or not key.endswith('-' + h) or any(r['folder'] == key for r in runs):
            raise ValueError(f'Ambiguous attempt or harness: {key}')
        if any(x in (key + row['model']).lower() for x in PRIVATE_EXCLUDE) or row['provider'] == 'qwen-tailnet':
            raise ValueError('Run excluded by the existing site publication rules')
        ok = item['status'] == 'ok'
        if ok and not (OUT / 'g' / key / 'index.html').is_file():
            raise ValueError(f'Missing reviewed scene in v2/g/{key}')
        runs.append(dict(folder=key, stem=key.rsplit('-', 1)[0], h=h, model=item['model'] or row['model'],
                         name=item['name'] or row['model'], sec=int(row['seconds']), cloud=row['provider']=='openrouter-floor',
                         open=item['open']=='1', x=item['extreme']=='1', version=row['harness_version'],
                         **{k:row.get(k) for k in ('tokens_input','tokens_output','tokens_cached','tokens_reasoning','requests')},
                         tested=row.get('end','')[:10],
                         runtime=row['runtime_build'] or row['provider'], tokens=row['tokens_total'],
                         fresh=int(row['tokens_total'])-int(row['tokens_cached']) if row.get('tokens_cached') and row['tokens_total'] else None,
                         cost=float(row['cost_usd']) if row.get('cost_usd') else None,
                         served=row.get('served_by') or '', rbilled=row.get('reasoning_billed') or '',
                         ok=ok))
    missing = selected.keys() - {r['folder'] for r in runs}
    if missing:
        raise ValueError(f'Missing in results.tsv: {missing}')
    return runs


def switch(page, target, classic):
    # Classic's ranking is an anchor on the duel page. Preserve that destination.
    label = ('2.0' if classic else '1.0')
    prefix = 'v2/' if classic else '../'
    if not classic:
        target = {'index.html': CLASSIC['en'], 'de.html': CLASSIC['de']}.get(target, target)
    link = f'<a class="edition" href="{prefix}{target}" aria-label="GiraffeBench {label}">{label}</a>'
    page = re.sub(r'<a class="edition"[^>]*>.*?</a>', '', page)
    if classic:
        return page.replace('</small></a></h1>', '</small></a>' + link + '</h1>', 1)
    return page.replace('GiraffeBench <small>2.0</small></a>', 'GiraffeBench</a> '+link+'<small>2.0</small>', 1)


def metadata(lang, index):
    de = lang == 'de'
    base = 'https://giraffebench.net/v2/'
    urls = {key:base + ('' if pages[index]=='index.html' else pages[index]) for key,pages in PAGES.items()}
    urls['x-default'] = urls['en']
    title, description = [
        ('GiraffeBench 2.0 – KI-Modelle animieren Giraffen in Three.js',
         'Vergleiche KI-Modelle bei einer 3D-Aufgabe von c’t 3003. Spiele die Szenen mit Mutter und Kalb ab und vergleiche pi und OpenCode direkt im Browser.'),
        ('Giraffen-Duell und Rangliste der KI-Modelle · GiraffeBench 2.0',
         'Hier findest du den Stand der Abstimmung und die Community-Rangliste für die Three.js-Aufgabe am Wasserloch. Die Ergebnisse von 1.0 bleiben getrennt.'),
        ('Prompt und Methodik des KI-Benchmarks · GiraffeBench 2.0',
         'Lies den Originalprompt für die Giraffen am Wasserloch und erfahre, wie sich die Läufe mit pi und OpenCode vergleichen lassen und wie die Rangliste entsteht.')
    ][index] if de else [
        ('GiraffeBench 2.0 – AI models animate giraffes in Three.js',
         'Play the 3D giraffe and calf scenes from the c’t 3003 coding benchmark. Compare AI models and their pi and OpenCode runs side by side in your browser.'),
        ('Giraffe duel and AI model ranking · GiraffeBench 2.0',
         'Check voting status and the community ranking for the Three.js waterhole challenge. The 1.0 results are ranked separately.'),
        ('AI benchmark prompt and methodology · GiraffeBench 2.0',
         'Read the original waterhole prompt, learn how to compare pi and OpenCode runs and see how community votes determine the ranking.')
    ][index]
    url=urls[lang]
    alternates=''.join(f'<link rel="alternate" hreflang="{key}" href="{value}">' for key,value in urls.items())
    data={'@context':'https://schema.org','@type':'CollectionPage' if index==0 else 'WebPage',
          'url':url,'inLanguage':lang,'name':title,'description':description,
          'isPartOf':{'@type':'WebSite','name':'GiraffeBench','url':'https://giraffebench.net/'}}
    alt='Giraffen am Wasserloch in Three.js' if de else 'Three.js giraffes at the waterhole'
    return f'''<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}">
<link rel="canonical" href="{url}">{alternates}
<meta property="og:type" content="website"><meta property="og:site_name" content="GiraffeBench">
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{base}bilder/inkling-mini-llamacpp-4090-pi.jpg">
<meta property="og:image:alt" content="{alt}"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{json.dumps(data,ensure_ascii=False)}</script>'''


def shell(lang, index, content):
    de = lang=='de'
    home, duel, method, anchor = PAGES[lang]
    title = ('Galerie','Duell','Methodik','Rangliste') if de else ('Gallery','Duel','Methodology','Ranking')
    links = [home,duel,method,duel+'#'+anchor]
    nav = ''.join('<a href="'+links[i]+'"'+(' aria-current="page"' if index==i else '')+'>'+title[i]+'</a>' for i in [0,1,3,2])
    langs = ''.join('<a hreflang="'+l+'" href="'+PAGES[l][index]+'"'+(' aria-current="page"' if l==lang else '')+'>'+l.upper()+'</a>' for l in ['en','de'])
    origin = (ROOT / CLASSIC[lang]).read_text()
    footer = '<footer class="wrap">'+unclassic(origin[origin.index('<p class="flinks">'):origin.index('</footer>')])+'</footer>'
    page = f'''<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
{metadata(lang,index)}
<link rel="icon" href="../giraffe.svg"><link rel="stylesheet" href="../site.css"><link rel="stylesheet" href="waterhole.css">
<script defer src="../edition.js"></script><script defer src="../prompt.js"></script></head><body>
<header class="wrap"><div class="top">
<a class="logo" href="{home}"><picture><source srcset="../logo-dark.png" media="(prefers-color-scheme:dark)"><img src="../logo-light.png" alt="c't 3003"></picture></a>
<div class="ttl"><h1><a class="home" href="{home}">GiraffeBench <small>2.0</small></a></h1></div>
<nav class="sections" aria-label="{'Bereiche' if de else 'Sections'}">{nav}</nav><nav class="lang" aria-label="Language">{langs}</nav>
</div></header>
{content}
{footer}</body></html>'''
    return switch(page, PAGES[lang][index], False)


def prompt(de):
    return f'''<section class="task"><h3>{'Der Originalprompt' if de else 'Original prompt'}</h3>
<p id="prompt" lang="en">{esc(PROMPT)}</p><button type="button" id="copy" aria-live="polite">{'Prompt kopieren' if de else 'Copy prompt'}</button>
<a href="prompt.txt">{'Textdatei öffnen' if de else 'Open text file'}</a></section>'''


MODELS = json.loads((ROOT/'tools/waterhole-models.json').read_text())
# Per-run card notes, e.g. provider trouble before the counted attempt: {folder: {"de": ..., "en": ...}}
RUN_NOTES = json.loads((ROOT/'tools/v2-run-notes.json').read_text())


def memory(model):
    size=sum(part['size'] for part in model.get('files', []))/1e9
    return math.ceil(round(size+max(1.5,size*.1),3)) if size else ''


def harness(r):
    version=re.sub(r'^(opencode |pi )?v?', '', r['version'], flags=re.I)
    return (HARNESSES[r['h']]+' '+version).strip()


def duration(r):
    s=r['sec']   # same as Classic
    return f'{s} s' if s<120 else f'{round(s/60)} min'


def panel(r, de, hidden):
    tr=lambda a,b: a if de else b
    def number(v):
        return format(int(v),',').replace(',', '.' if de else ',') if v not in (None,'') else '–'
    def dec(v):
        return str(v).replace('.',',') if de else str(v)
    def day(d):
        # Same date format as Classic: 3. Dezember 2026 / December 3, 2026
        months=(['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'] if de else
                ['January','February','March','April','May','June','July','August','September','October','November','December'])
        y,m,d_=d[:10].split('-')
        return f'{int(d_)}. {months[int(m)-1]} {y}' if de else f'{months[int(m)-1]} {int(d_)}, {y}'
    def usd(x):
        # Same money format as Classic.
        v='0' if x==0 else dec(f'{x:.2f}' if x>=0.1 else f'{x:.{1-math.floor(math.log10(x))}f}')   # 2 decimals; below 0.10 two significant digits
        return f'{v} $' if de else f'${v}'
    def row(label, value, wide=False):
        css=' class="wide"' if wide else ''
        return f'<div{css}><dt>{label}</dt><dd>{value}</dd></div>'
    key=r['folder']
    model=MODELS.get(r['stem'],{})
    cloud=model.get('cloud')
    title=esc(r['name']+tr(' mit ',' with ')+harness(r))
    runtime=esc(r['runtime'])
    if r['ok']:
        action=tr('Szene öffnen','Open scene')
        pic=f'<img src="bilder/{key}.jpg" alt="{title}" loading="lazy" width="960" height="540">' if (OUT/'bilder'/f'{key}.jpg').is_file() else ''
        shot=f'<a class="shot" href="g/{key}/index.html" data-title="{title}">{pic}<span>{action}</span></a>'
        embed=f'<p class="embp"><button type="button" class="emb" data-run="{key}" data-title="{title}">{tr("Einbetten","Embed")}</button></p>'
    else:
        shot='<div class="noshot">'+tr('Keine lauffähige Szene','No working scene')+'</div>'
        embed=''
    tags='<span class="tag ow">Open Weights</span>' if r['open'] else '<span class="tag cw">Closed</span>' if cloud else ''
    tags+='<span class="tag cl">Cloud</span>' if r['cloud'] else '<span class="tag lo">'+tr('lokal getestet','tested locally')+'</span>'
    tags+=f'<span class="tag">{esc(harness(r))}</span>'
    sub=runtime
    info=''
    if cloud:
        # Same facts as a Classic cloud card: OpenRouter model, weights, release day, serving provider.
        sub=esc(cloud['vendor'])+' · OpenRouter'
        url='https://openrouter.ai/'+esc(cloud['or_id'])
        info+=row(tr('Modell bei OpenRouter','Model on OpenRouter'),f'<a href="{url}">{esc(cloud["or_id"])}</a>')
        weights=f'<a href="https://huggingface.co/{esc(cloud["hf"])}">{esc(cloud["hf"])}</a>' if cloud['hf'] else tr('Geschlossenes Modell, Gewichte nicht veröffentlicht','Closed model, weights not published')
        info+=row(tr('Gewichte','Weights'),weights)
        info+=row(tr('Erschienen','Released'),day(cloud['created'])+' <span class="muted">('+tr('Tag, an dem das Modell bei OpenRouter erschien','date the model was added to OpenRouter')+')</span>')
        runtime=tr('Cloud über OpenRouter, ausgeliefert von ','Cloud via OpenRouter, served by ')+esc(r.get('served') or cloud['vendor'])
        reasoning=r.get('rbilled') or r.get('tokens_reasoning')
        think=tr('Voreinstellung des Modells','Model default')+' <span class="muted">('+tr('pi und OpenCode schickten OpenRouter keine Thinking-Einstellung, es galt die Voreinstellung des Modells','pi and OpenCode sent no thinking setting to OpenRouter, so the model default applied')+')</span>'
        if reasoning not in (None,'','0'):
            think+='<br>'+number(reasoning)+tr(' Reasoning-Tokens abgerechnet',' reasoning tokens billed')
    elif model:
        scale=tr(' Mrd.',' B')
        params=dec(model['parameters'])+scale+' '+model['arch']
        sub=f'{params} · ≈ {memory(model)} GB · {runtime}'
        info+=row(tr('Parameter','Parameters'),params+', '+dec(model['active'])+scale+tr(' aktiv',' active'))
        info+=row(tr('Speicher','Memory'),f'≈ {memory(model)} GB')
        info+=row(tr('Quantisierung','Quantization'),esc(model['quant']))
        files=''
        for f in model['files']:
            label=esc(f['path'].split('/')[-1])
            # a file may name its own URL (Ollama registry) instead of the Hugging Face repo
            url=f.get('url') or f'https://huggingface.co/{model["repo"]}/blob/main/{f["path"]}'
            files+=f'<li><a href="{esc(url)}">{label}</a> · {dec(round(f["size"]/1e9,1))} GB<code>{f["sha256"]}</code></li>'
        info+=row(tr('Modelldatei','Model file'),esc(model.get('source',model['repo']))+f'<details class="hashes"><summary>{esc(model.get("format","GGUF"))} · SHA256</summary><ul class="hash">{files}</ul></details>')
        info+=row(tr('Erschienen','Released'),day(model['date']))
    info+=row(tr('Testsystem','Test system'),runtime)
    info+=row('Harness',esc(harness(r)))
    if cloud:
        info+=row('Thinking',think)
    if r.get('tested'):
        info+=row(tr('Testdatum','Test date'),day(r['tested']))
    info+=row(tr('Coding-Zeit','Coding time'),duration(r)+' · '+number(r.get('requests'))+tr(' Anfragen',' requests'))
    notes=[]
    if len(r.get('seconds',[]))>1:
        notes.append(tr('Zwei Versuche zusammen. Im ersten fehlte die index.html.', 'Both attempts included. The first produced no index.html.'))
        info+=row(tr('Versuche','Attempts'),' + '.join(f'{s//60} min {s%60:02} s' for s in r['seconds']))
    hosts=external_hosts(key) if r['ok'] else []
    if hosts:
        names=', '.join({'cdn.jsdelivr.net':'jsDelivr','unpkg.com':'unpkg'}.get(h,h) for h in hosts)
        notes.append(tr(f'Lädt Three.js über {names}. Internet erforderlich.', f'Loads Three.js via {names}. Internet required.'))
    if key in RUN_NOTES:
        notes.append(esc(tr(RUN_NOTES[key]['de'], RUN_NOTES[key]['en'])))
    if cloud and r.get('rbilled') and r.get('tokens_reasoning') in (None,'','0'):
        r=dict(r,tokens_reasoning=r['rbilled'])   # pi logs no reasoning count; OpenRouter's billed figure fills it
    output=r.get('tokens_output')
    tps=round(int(output)/r['sec'],3) if output not in (None,'') and r['sec'] else ''
    stats=[(tr('Coding-Zeit','Coding time'),duration(r)),(tr('Tempo','Speed'),dec(round(tps,1))+' Tok/s' if tps!='' else '–'),
           (tr('Neue Tokens','New tokens'),number(r.get('fresh'))),(tr('Inkl. Cache','Incl. cache'),number(r['tokens']))]
    breakdown=[(tr('Eingabe neu','New input'),'tokens_input'),(tr('Aus Cache','Cached'),'tokens_cached'),
               (tr('Ausgabe','Output'),'tokens_output'),('Reasoning','tokens_reasoning')]
    info+=row('Tokens',number(r['tokens'])+' · '+tr('inkl. Cache','incl. cache'))
    for label,field in breakdown:
        if r.get(field) not in (None,''):
            info+=row(label,number(r[field]))
    price=''
    if cloud:
        per=lambda x:usd(x*1e6)
        listed=tr('Listenpreis pro Million Tokens: {i} Eingabe, {c} Cache, {o} Ausgabe','list price per million tokens: {i} input, {c} cached, {o} output').format(
            i=per(cloud['prompt']),o=per(cloud['completion']),c=per(cloud['cache'] if cloud['cache'] is not None else cloud['prompt']))
        cost=r.get('cost')
        if cost is not None:
            price=f'{cost:.8f}'
        info+=row(tr('OpenRouter-Kosten (real, über API)','OpenRouter cost (real, via API)'),(usd(cost) if cost is not None else '–')+f' <span class="muted">({listed})</span>',True)
        stats=[stats[0],(tr('Tempo (Anbieter)','Speed (provider)'),stats[1][1]),(tr('Kosten (real, API)','Cost (real, API)'),usd(cost) if cost is not None else '–'),stats[3]]
    if model and not r['cloud']:
        rates=model.get('rates')
        if rates and all(r.get(k) not in (None,'') for k in ('tokens_input','tokens_output','tokens_cached')):
            price=sum(int(r[field])*rates[k] for field,k in [('tokens_input','prompt'),('tokens_cached','cache'),('tokens_output','completion')])
            url='https://openrouter.ai/'+rates['id']
            estimate=dec(round(price,4))+' USD'
            info+=row(tr('OpenRouter (theoretisch, Tarife wie in Classic)','OpenRouter (hypothetical, Classic rates)'),f'{estimate} · <a href="{url}">{rates["id"]}</a>',True)
        if model.get('watts'):   # no figure for systems whose power draw was not measured (Olares)
          wh=model['watts']*r['sec']/3600
          info+=row(tr('Strom (Schätzung)','Electricity (estimate)'),f'{round(wh)} Wh · {dec(round(wh*.0373,1))} ct ({model["watts"]} W × {duration(r)}, {dec(0.373)} €/kWh)',True)
    kv=''.join(f'<div><span>{label}</span><b>{value}</b></div>' for label,value in stats)
    text=''.join(f'<p class="note">{line}</p>' for line in notes)
    extra=[cloud['vendor'],cloud['or_id'],'cloud openrouter','open weights' if cloud['hf'] else 'closed'] if cloud else []
    search=' '.join([key,r['name'],r['runtime'],harness(r),model.get('repo',''),model.get('arch',''),*extra,*notes]).lower()
    return f'''<div class="run" id="run-{key}" data-h="{r['h']}" data-ok="{int(r['ok'])}" data-sec="{r['sec']}" data-tok="{r['tokens']}" data-price="{price}" data-tps="{tps}" data-s="{esc(search)}"{" hidden" if hidden else ""}>
{shot}<div class="body"><p class="tags">{tags}</p><h3>{esc(r['name'])}</h3>
<p class="sub">{sub}</p><div class="kv">{kv}</div>{text}
<details class="more"><summary>Details</summary><dl>{info}</dl>{embed}</details></div></div>'''


def gallery(lang, runs):
    de=lang=='de'
    # .gw keeps the last word and the pixel giraffe together on narrow screens
    title='2.0-Prompt <span class="gw">(komplexer)</span>' if de else '2.0 prompt <span class="gw">(more complex)</span>'
    intro=('Welches LLM programmiert die überzeugendste Giraffe in Three.js? (Jetzt mit Kalb am Wasserloch!)' if de else
           'Which LLM builds the most convincing giraffe in Three.js? (Now with a calf at the waterhole!)')
    show= 'Prompt ansehen' if de else 'View prompt'
    page=f'''<div class="wrap"><section class="intro"><div><h2>{title}</h2><p>{intro}</p></div>
<details><summary><code aria-hidden="true">&gt;_</code> {show}</summary><div class="prompt">{prompt(de)}</div></details></section></div>'''
    # Share Classic’s controls and dialogs, but never copy its run measurements.
    classic=unclassic((ROOT/CLASSIC[lang]).read_text())
    controls=classic[classic.index('<div class="bar">'):classic.index('<article class="card"')]
    controls=controls.replace('Giraffe works','Scene starts').replace("Doesn't work","Doesn't start")
    controls=controls.replace('Giraffe läuft','Szene startet').replace('Läuft nicht','Startet nicht')
    controls=controls.replace('id="g"', 'id="g" data-edition="2"')
    for key in ('fo','ft'):
        controls=controls.replace(f'id="{key}"', f'id="{key}" hidden disabled')
    page+=controls
    groups={}
    for r in runs:
        groups.setdefault(r['stem'],[]).append(r)
    for stem,group in groups.items():
        group.sort(key=lambda r:r['h']!='pi')
        model=MODELS.get(stem,{})
        page+=f'''<article class="card" id="m-{stem}" data-date="{model.get("date","")}" data-p="{model.get("parameters","")}" data-mem="{memory(model)}" data-arch="{model.get("arch","")}" data-cloud="{int(group[0]['cloud'])}">'''
        if len(group)>1:
            page+='<div class="tabs" role="group" aria-label="Harness">'
            for i,r in enumerate(group):
                dot='ok' if r['ok'] else ''
                page+=f'<button type="button" data-i="{i}" aria-pressed="{str(i==0).lower()}"><i class="dot {dot}"></i>{HARNESSES[r["h"]]}</button>'
            page+='</div>'
        page+=''.join(panel(r,de,i>0) for i,r in enumerate(group))+'</article>\n'
    page+=classic[classic.index('</div><p class="empty" id="none"'):classic.index('</main>')+7]
    dialogs=classic[classic.index('<dialog id="em"'):classic.index('<script src="compare.js')]
    page=page.replace('loading="lazy"', 'fetchpriority="high"', 1)
    if len(runs)<=6:
        page=page.replace('loading="lazy"', 'loading="eager"')
    return page+dialogs+'<script src="../compare.js"></script><script src="../gallery.js"></script>'


def external_hosts(folder):
    pattern = re.compile(r'''(?:src\s*=\s*|<link[^>]*?href\s*=\s*|from\s*|(?:fetch|import)\s*\(\s*|:\s*)["']https?://([^/"'\s]+)/''')
    hosts=set()
    for path in (OUT/'g'/folder).rglob('*'):
        if path.suffix.lower() in {'.html','.css','.js','.mjs'}:
            hosts.update(pattern.findall(path.read_text(errors='replace')))
    return sorted(hosts - {'www.w3.org','giraffebench.net'})


def write_embeds(runs):
    catalog={}
    for r in runs:
        if not r['ok']:
            continue
        entry={'s':r['stem'], 'x':external_hosts(r['folder'])}
        for lang in PAGES:
            if r['cloud'] and r.get('cost') is not None:
                # Same line as a Classic cloud embed: harness · Cloud · time · real cost.
                de=lang=='de'; c=r['cost']; v='0' if c==0 else f'{c:.4f}' if c<0.01 else f'{c:.3f}' if c<1 else f'{c:.2f}'
                money=v.replace('.',',')+' $' if de else '$'+v
                entry[lang]=dict(n=r['name'],m=' · '.join([harness(r),'Cloud',duration(r),money]))
            else:
                entry[lang]=dict(n=r['name'],m=' · '.join([harness(r),r['runtime'],duration(r)]))
        catalog[r['folder']]=entry
    (OUT/'embed.json').write_text(json.dumps(catalog,ensure_ascii=False)+'\n')
    template=(ROOT/'embed.html').read_text()
    (OUT/'embed.html').write_text(template.replace('logo-light.png','../logo-light.png').replace('logo-dark.png','../logo-dark.png'))
    for directory in [ROOT,OUT]:
        # file:// cannot reliably fetch adjacent JSON. Use a generated script only there.
        (directory/'embed-local.js').write_text('window.embedCatalog='+ (directory/'embed.json').read_text().strip()+';\n')


def duel_page(lang, live):
    de = lang=='de'
    home, duel, _, anchor=PAGES[lang]
    tr = lambda a,b: a if de else b
    question=tr('Welche Szene erfüllt die Aufgabe besser?', 'Which scene better meets the brief?')
    hint=tr('Achte auf den Gang, das Stolpern des Kalbs und die Reaktion des Wassers. Schau dir beide Schleifen vollständig an.',
            'Watch the gait, the calf’s stumble and the water. Give both scenes a full loop.')
    # The question itself sits above the two scenes (from the Classic duel UI), so the page title names the duel.
    start=f'<main class="wrap quant duel"><h2>{tr("Giraffen-Duell","Giraffe duel")}</h2><p class="qi">{hint}</p>'
    if not live:
        return f'''<main class="wrap"><section class="intro"><div><h2>{tr('Giraffen-Duell','Giraffe duel')}</h2>
<p>{tr('Die Abstimmung für 2.0 ist noch geschlossen. In der Galerie kannst du die Szenen schon vergleichen.', 'Voting for 2.0 is not open yet. You can already compare scenes in the gallery.')}</p>
<a href="{home}">{tr('Szenen vergleichen','Compare scenes')}</a></div></section>
<section class="durank" id="{anchor}"><h2>{tr('Rangliste der Community','Community ranking')}</h2>
<p>{tr('Die Rangliste für 2.0 entsteht aus den neuen Duellen. Die bisherigen Stimmen zählen weiter für 1.0.', 'New duels will determine the 2.0 ranking. Existing votes still count towards 1.0.')}</p>
<a href="../{duel}#{anchor}">{tr('Rangliste von 1.0 ansehen','View the 1.0 ranking')}</a></section></main>'''
    # Reuse the production duel UI, but bind it only to the independent v2 Worker.
    original=(ROOT/duel).read_text()
    body=unclassic(original[original.index('<div id="du"'):original.index('</main>')])
    body=re.sub('data-api="[^"]+"', 'data-api="https://giraffen-duell-v2.ct3003.workers.dev"', body)
    body=body.replace('localhost:8787','localhost:8788')
    body=body.replace('/* the ranking is public, so a local preview shows the live one too */','')
    body=body.replace('(root.dataset.api||API)', 'API')
    body=body.replace("QUANT=MAIN==='de.html'?'quant-vergleich.html':'quants.html'", "QUANT=MAIN")
    body=re.sub(r'"q": "[^"]+"', '"q": "'+question+'"',body)
    body=re.sub(r'"intro": "[^"]+"', '"intro": "'+hint+'"',body)
    body=re.sub(r'(<p class="duq"[^>]+>).*?</p>',r'\g<1>'+question+'</p>',body)
    body=body.replace("x.stem?MAIN+'#m-'+encodeURIComponent(x.stem):QUANT",
                      "x.folder?MAIN+'#run-'+encodeURIComponent(x.folder):MAIN+'#m-'+encodeURIComponent(x.stem)")
    if 'giraffen-duell.ct3003' in body or 'localhost:8787' in body:
        raise ValueError('Classic endpoint in v2')
    return start+body+'</main>'


def worker(directory, runs, batch, source):
    # Use a new directory, never overwrite the Classic Worker or copy its config or secrets.
    directory=directory.resolve()
    if directory == ROOT or ROOT in directory.parents:
        raise ValueError('Keep the Worker outside the static site')
    directory.mkdir(exist_ok=False)
    (directory/'src').mkdir()
    for filename in ['src/index.js','src/rank.js','schema.sql','migrate-last.sql']:
        shutil.copyfile(source/filename,directory/filename)
    keys = ('stem','folder','name','h','sec','cloud','open','model','x')
    # Stable opaque IDs across exports. Keep this key in the private runner directory.
    keyfile = batch / '_runner' / 'waterhole-id.key'
    if not keyfile.exists():
        keyfile.write_bytes(secrets.token_bytes(32))
        keyfile.chmod(0o600)
    key = keyfile.read_bytes()
    if len(key)!=32:
        raise ValueError('Unexpected Waterhole ID key')
    catalog = {hmac.digest(key,r['folder'].encode(),'sha256').hex()[:16]:
               {k:r[k] for k in keys} for r in runs if r['ok']}
    (directory/'src/runs.json').write_text(json.dumps(catalog,indent=2,ensure_ascii=False)+'\n')
    (directory/'wrangler.toml').write_text('''name = "giraffen-duell-v2"
main = "src/index.js"
compatibility_date = "2026-10-01"
[vars]
ALLOW = "https://giraffebench.net,https://www.giraffebench.net,http://localhost:8791"
MIN_DUELS = "10"
SESSION_LIMIT = "300"
IP_LIMIT = "3000"
PAGES_BASE = "https://giraffebench.net/v2/g/"
[triggers]
crons = ["*/2 * * * *"]
[[d1_databases]]
binding = "DB"
database_name = "giraffen-duell-v2"
database_id = "REPLACE_WITH_NEW_V2_D1_ID"
''')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--batch',type=Path)
    parser.add_argument('--worker-out',type=Path)
    parser.add_argument('--worker-source',type=Path,help='private directory of the Classic duel Worker')
    parser.add_argument('--review-sheet',action='store_true')
    parser.add_argument('--live-duel',action='store_true')
    args=parser.parse_args()
    if (args.review_sheet or args.worker_out) and not args.batch:
        parser.error('Provide --batch with a separate Waterhole runner directory')
    if args.worker_out and not args.worker_source:
        parser.error('Provide --worker-source with the Classic duel Worker directory')
    if args.review_sheet:
        review_sheet(args.batch)
        return
    runs=list(initial_runs())
    batch_runs=collect(args.batch)
    duplicates={r['folder'] for r in runs} & {r['folder'] for r in batch_runs}
    if duplicates:
        parser.error(f'Already included in waterhole-runs.json: {duplicates}')
    runs.extend(batch_runs)
    if (args.live_duel or args.worker_out) and len({r['model'] for r in runs if r['ok']})<2:
        parser.error('Need working scenes by at least two different models')
    # A partial batch must never silently erase published runs.
    if (OUT/'de.html').exists():
        old_gallery = (OUT/'de.html').read_text()
        previous = set(re.findall(r'<div class="run" id="run-([^"]+)"', old_gallery))
        removed = previous - {r['folder'] for r in runs}
        if removed:
            parser.error(f'Incomplete import. Supply the cumulative --batch. Missing runs: {sorted(removed)}')
    if args.worker_out:
        worker(args.worker_out,runs,args.batch,args.worker_source)
    write_embeds(runs)
    for lang,(home,duel,method,anchor) in PAGES.items():
        de=lang=='de'
        intro=('Jedes Modell bekommt denselben englischen Prompt. Die Aufgabe ist eine 3D-Animation in Three.js, die direkt im Browser läuft.' if de else
               'Every model gets the same English prompt. The task is to create a Three.js animation that runs directly in a browser.')
        guide = [
            ('Die Aufgabe', 'What to watch for',
             'Die Mutter geht zum Wasser, trinkt und geht weiter. Ihr Kalb stolpert und fängt sich wieder. Achte beim Abspielen auf die Hufe, die Wellen am Maul und die Tropfen beim Anheben des Kopfes.',
             'The mother approaches the water, drinks and walks away. Her calf stumbles and recovers. Watch the hooves, the ripples at the muzzle and the drops as the mother raises her head.'),
            ('Zwei Werkzeuge, ein Modell', 'Two tools, one model',
             'pi und OpenCode sind die Werkzeuge, mit denen das Modell programmiert. Wechsle im Vorschaubild zwischen beiden Läufen. Das grüne Signal bedeutet nur, dass die Szene startet.',
             'pi and OpenCode are the tools the model uses to write code. Switch between runs in the preview. A green dot means the scene starts. It says nothing about animation quality.'),
            ('Die Rangliste', 'The ranking',
             'Nur die Stimmen aus den 2.0-Duellen zählen für diese Rangliste. Die Ergebnisse der laufenden Giraffe aus 1.0 bleiben getrennt.',
             'Only votes from 2.0 duels count towards this ranking. The 1.0 walking giraffe results stay separate.')
        ]
        explanation=''.join(f'<h3>{item[not de]}</h3><p>{item[2+int(not de)]}</p>' for item in guide)
        info=f'''<main class="wrap"><section class="intro"><div><h2>{'Methodik' if de else 'Methodology'}</h2><p>{intro}</p></div></section>
<div class="opening"><section>{explanation}<a href="{home}">{'Zur Galerie' if de else 'Explore the gallery'}</a></section>{prompt(de)}</div></main>'''
        for index, content in enumerate([gallery(lang,runs),duel_page(lang,args.live_duel),info]):
            name=PAGES[lang][index]
            (OUT/name).write_text(shell(lang,index,content))
        for filename,target in [(CLASSIC[lang],home),(method,method),(duel,duel),('quant-vergleich.html' if de else 'quants.html',home)]:
            p=ROOT/filename
            page=switch(p.read_text(),target,True)
            if filename==duel and 'src="edition.js' not in page:
                page=page.replace('</body>','<script src="edition.js"></script></body>')
            if p.read_text()!=page:
                p.write_text(page)
    paths = ['v1.html', 'v1-de.html', 'methodology.html', 'methodik.html', 'quants.html', 'quant-vergleich.html', 'duel.html', 'duell.html']
    paths.extend('v2/'+('' if name=='index.html' else name) for pages in PAGES.values() for name in pages[:3])
    entries = ''.join(f'<url><loc>https://giraffebench.net/{path}</loc></url>\n' for path in paths)
    (ROOT/'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+entries+'</urlset>\n')
    version_assets.main()   # cache busting: ?v=<hash> on CSS and JS references
    print(f'{len(runs)} reviewed, {sum(r["ok"] for r in runs)} working, live duel = {args.live_duel}')


if __name__=='__main__':
    main()
