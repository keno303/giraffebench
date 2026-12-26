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
import subprocess
import urllib.request
from datetime import date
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
                         # A cloud model with published weights is open, whatever the review sheet says.
                         open=item['open']=='1' or bool(MODELS.get(key.rsplit('-', 1)[0],{}).get('cloud',{}).get('hf')), x=item['extreme']=='1', version=row['harness_version'],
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


# Snapshot of the community ranking, refreshed with --ranking. The gallery prints it instead of asking the Worker,
# so opening the gallery contacts no other host.
RANKING_FILE = ROOT/'tools/v2-ranking.json'
RANKING_API = 'https://giraffen-duell-v2.ct3003.workers.dev/ranking'


def fetch_ranking():
    request = urllib.request.Request(RANKING_API, headers={'User-Agent': 'giraffebench-build'})
    data = json.load(urllib.request.urlopen(request, timeout=30))
    if not data['rows']:
        raise ValueError('Empty ranking')
    rows = {x['folder']: dict(elo=x['elo'], n=x['n'], rank=x['rank'], prov=x['prov'], best=x['best'], worst=x['worst']) for x in data['rows']}
    RANKING_FILE.write_text(json.dumps(dict(date=date.today().isoformat(), votes=data['votes'], rows=rows), indent=1)+'\n')


def ranking():
    return json.loads(RANKING_FILE.read_text())


def long_date(d, de):
    # Same date format as 1.0: 3. Dezember 2026 / December 3, 2026
    months=(['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'] if de else
            ['January','February','March','April','May','June','July','August','September','October','November','December'])
    y,m,d_=d[:10].split('-')
    return f'{int(d_)}. {months[int(m)-1]} {y}' if de else f'{months[int(m)-1]} {int(d_)}, {y}'


def money(x, de):
    # 2 decimals; below 0.10 two significant digits
    v='0' if x==0 else f'{x:.2f}' if x>=0.1 else f'{x:.{1-math.floor(math.log10(x))}f}'
    return v.replace('.',',')+' $' if de else '$'+v


def rank_tag(score, day, de):
    place=score['rank'] if not score['prov'] or score['best']==score['worst'] else f"{score['best']}–{score['worst']}"
    day=long_date(day,de)
    hint=f"Community-Rangliste, Stand {day}: {score['n']} Duelle" if de else f"Community ranking as of {day}: {score['n']} duels"
    if score['prov']:
        hint+=', deshalb vorläufig' if de else ', so still provisional'
    _,page,_,anchor=PAGES['de' if de else 'en']
    return f'<a class="tag rk" href="{page}#{anchor}" title="{hint}">{"Platz" if de else "Rank"} {place} · {score["elo"]} {"Punkte" if de else "points"}</a>'


def memory(model):
    size=sum(part['size'] for part in model.get('files', []))/1e9
    return math.ceil(round(size+max(1.5,size*.1),3)) if size else ''


def harness(r):
    version=re.sub(r'^(opencode |pi )?v?', '', r['version'], flags=re.I)
    return (HARNESSES[r['h']]+' '+version).strip()


def duration(r):
    s=r['sec']   # same as Classic
    return f'{s} s' if s<120 else f'{round(s/60)} min'


def panel(r, de, hidden, ranks):
    tr=lambda a,b: a if de else b
    def number(v):
        return format(int(v),',').replace(',', '.' if de else ',') if v not in (None,'') else '–'
    def dec(v):
        return str(v).replace('.',',') if de else str(v)
    def short(v):
        # 126.883.555 is hard to read on a card: 126,9 Mio. (the exact figure is in the details)
        if v in (None,'') or int(v)<1e6:
            return number(v)
        return dec(f'{int(v)/1e6:.1f}')+tr(' Mio.','M')
    day=lambda d: long_date(d,de)
    usd=lambda x: money(x,de)
    def row(label, value, wide=False, css=''):
        css=' '.join(filter(None,['wide' if wide else '',css]))
        return f'<div{f" class={chr(34)}{css}{chr(34)}" if css else ""}><dt>{label}</dt><dd>{value}</dd></div>'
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
    score=ranks['rows'].get(key) if r['ok'] else None
    tags=rank_tag(score,ranks['date'],de) if score else ''
    tags+='<span class="tag ow">Open Weights</span>' if r['open'] else '<span class="tag cw">Closed</span>' if cloud else ''
    tags+='<span class="tag cl">Cloud</span>' if r['cloud'] else '<span class="tag lo">'+tr('lokal getestet','tested locally')+'</span>'
    tags+=f'<span class="tag hv">{esc(harness(r))}</span>'   # only shown where the harness tabs are not
    # Details in three groups: what the model is, how it was tested, what the run used.
    about=test=use=''
    sub=runtime
    if cloud:
        sub=esc(cloud['vendor'])
        url='https://openrouter.ai/'+esc(cloud['or_id'])
        about+=row('OpenRouter',f'<a href="{url}">{esc(cloud["or_id"])}</a>')
        weights=f'<a href="https://huggingface.co/{esc(cloud["hf"])}">{esc(cloud["hf"])}</a>' if cloud['hf'] else tr('nicht veröffentlicht','not published')
        about+=row(tr('Gewichte','Weights'),weights)
        runtime=tr('Cloud, ausgeliefert von ','Cloud, served by ')+esc(r.get('served') or cloud['vendor'])
    elif model:
        scale=tr(' Mrd.',' B')
        params=dec(model['parameters'])+scale+' '+model['arch']
        sub=f'{params} · ≈ {memory(model)} GB · {runtime}'
        about+=row(tr('Parameter','Parameters'),params+', '+dec(model['active'])+scale+tr(' aktiv',' active'))
        about+=row(tr('Speicher','Memory'),f'≈ {memory(model)} GB')
        about+=row(tr('Quantisierung','Quantization'),esc(model['quant']))
        files=''
        for f in model['files']:
            label=esc(f['path'].split('/')[-1])
            # a file may name its own URL (Ollama registry) instead of the Hugging Face repo
            url=f.get('url') or f'https://huggingface.co/{model["repo"]}/blob/main/{f["path"]}'
            files+=f'<li><a href="{esc(url)}">{label}</a> · {dec(round(f["size"]/1e9,1))} GB<code>{f["sha256"]}</code></li>'
        about+=row(tr('Modelldatei','Model file'),esc(model.get('source',model['repo']))+f'<details class="hashes"><summary>{esc(model.get("format","GGUF"))} · SHA256</summary><ul class="hash">{files}</ul></details>')
    released=cloud['created'] if cloud else model.get('date')
    if released:
        sub+=' · '+tr('erschienen ','released ')+day(released)
    test+=row(tr('Testsystem','Test system'),runtime)
    test+=row('Harness',esc(harness(r)))
    if cloud:
        test+=row('Thinking',tr('Voreinstellung des Modells','Model default'))
    if r.get('tested'):
        test+=row(tr('Testdatum','Test date'),day(r['tested']))
    if r.get('requests') not in (None,''):
        test+=row(tr('Anfragen','Requests'),number(r['requests']))
    notes=[]
    if len(r.get('seconds',[]))>1:
        notes.append(tr('Zwei Versuche zusammen. Im ersten fehlte die index.html.', 'Both attempts included. The first produced no index.html.'))
        test+=row(tr('Versuche','Attempts'),' + '.join(f'{s//60} min {s%60:02} s' for s in r['seconds']))
    hosts=external_hosts(key) if r['ok'] else []
    if hosts:
        names=', '.join({'cdn.jsdelivr.net':'jsDelivr','unpkg.com':'unpkg'}.get(h,h) for h in hosts)
        test+=row('Three.js',tr(f'lädt über {names}, braucht Internet', f'loads via {names}, needs internet'))
    if key in RUN_NOTES:
        notes.append(esc(tr(RUN_NOTES[key]['de'], RUN_NOTES[key]['en'])))
    raw_reasoning=int(r.get('tokens_reasoning') or 0)
    if cloud and r.get('rbilled') and r.get('tokens_reasoning') in (None,'','0'):
        r=dict(r,tokens_reasoning=r['rbilled'])   # pi logs no reasoning count; OpenRouter's billed figure fills it
    output=r.get('tokens_output')
    # pi counts reasoning as output, OpenCode lists it separately (then the total only adds up with it).
    count=lambda field: int(r.get(field) or 0)
    generated=count('tokens_output')
    if raw_reasoning and count('tokens')==count('tokens_input')+count('tokens_cached')+generated+raw_reasoning:
        generated+=raw_reasoning
    tps=round(generated/r['sec'],3) if output not in (None,'') and r['sec'] else ''
    speed=dec(round(tps,1))+' Tok/s' if tps!='' else '–'
    use+=row(tr('Tempo','Speed'),speed,css='small-only')   # phones drop it from the card
    use+=row(tr('Tokens gesamt','Total tokens'),number(r['tokens']))
    for label,field in [(tr('Eingabe neu','New input'),'tokens_input'),(tr('Aus Cache','Cached'),'tokens_cached'),
                        (tr('Ausgabe','Output'),'tokens_output'),('Reasoning','tokens_reasoning')]:
        if r.get(field) not in (None,''):
            use+=row(label,number(r[field]))
    price=''
    third=(tr('Neue Tokens','New tokens'),short(r.get('fresh')))
    if cloud:
        per=lambda x:usd(x*1e6)
        cost=r.get('cost')
        if cost is not None:
            price=f'{cost:.8f}'
        third=(tr('API-Kosten','API cost'),usd(cost) if cost is not None else '–')
        listed=tr('{i} Eingabe · {c} Cache · {o} Ausgabe','{i} input · {c} cached · {o} output').format(
            i=per(cloud['prompt']),o=per(cloud['completion']),c=per(cloud['cache'] if cloud['cache'] is not None else cloud['prompt']))
        use+=row(tr('Listenpreis pro Million Tokens','List price per million tokens'),listed,True)
    if model and not r['cloud']:
        rates=model.get('rates')
        if rates and all(r.get(k) not in (None,'') for k in ('tokens_input','tokens_output','tokens_cached')):
            price=sum(int(r[field])*rates[k] for field,k in [('tokens_input','prompt'),('tokens_cached','cache'),('tokens_output','completion')])
            url='https://openrouter.ai/'+rates['id']
            use+=row(tr('Bei OpenRouter hätte das gekostet','The same run on OpenRouter would cost'),f'{usd(price)} · <a href="{url}">{rates["id"]}</a>',True)
        if model.get('watts'):   # no figure for systems whose power draw was not measured (Olares)
          wh=model['watts']*r['sec']/3600
          use+=row(tr('Strom (Schätzung)','Electricity (estimate)'),f'{round(wh)} Wh · {dec(round(wh*.0373,1))} ct ({model["watts"]} W × {duration(r)}, {dec(0.373)} €/kWh)',True)
    stats=[(tr('Coding-Zeit','Coding time'),duration(r),''),(tr('Tempo','Speed'),speed,' class="dt"'),
           (*third,''),(tr('Tokens inkl. Cache','Tokens incl. cache'),short(r['tokens']),'')]
    kv=''.join(f'<div{css}><span>{label}</span><b>{value}</b></div>' for label,value,css in stats)
    text=''.join(f'<p class="note">{line}</p>' for line in notes)
    info=''.join(f'<h4>{head}</h4><dl>{rows}</dl>' for head,rows in [(tr('Modell','Model'),about),(tr('Testlauf','Test run'),test),(tr('Verbrauch','Usage'),use)] if rows)
    extra=[cloud['vendor'],cloud['or_id'],'cloud openrouter','open weights' if cloud['hf'] else 'closed'] if cloud else []
    search=' '.join([key,r['name'],r['runtime'],harness(r),model.get('repo',''),model.get('arch',''),*extra,*notes]).lower()
    return f'''<div class="run" id="run-{key}" data-h="{r['h']}" data-ok="{int(r['ok'])}" data-or="{int(bool(r['open']))}" data-score="{score['elo'] if score else ''}" data-sec="{r['sec']}" data-tok="{r['tokens']}" data-price="{price}" data-tps="{tps}" data-s="{esc(search)}"{" hidden" if hidden else ""}>
{shot}<div class="body"><p class="tags">{tags}</p><h3>{esc(r['name'])}</h3>
<p class="sub">{sub}</p><div class="kv">{kv}</div>{text}
<details class="more"><summary>Details</summary>{info}{embed}</details></div></div>'''


def gallery(lang, runs):
    de=lang=='de'
    ranks=ranking()
    # .gw keeps the last word and the pixel giraffe together on narrow screens
    title='GiraffeBench <span class="gw">2.0</span>'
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
    # The ranking only exists for 2.0 cards, so the option is added here.
    best=('Beste zuerst (Rangliste)' if de else 'Best first (ranking)')
    anchor='<option value="p:1">'
    if anchor not in controls:
        raise ValueError('Sort options changed in 1.0')
    controls=controls.replace(anchor,f'<option value="score:-1">{best}</option>'+anchor,1)
    controls=controls.replace('id="ft"','id="ft" hidden disabled')
    # 1.0 uses this select for "listed on OpenRouter"; here it filters by open weights (data-or on every run).
    options=('Offen und Closed','nur Open Weights','nur Closed') if de else ('Open and closed','Open weights only','Closed only')
    controls,found=re.subn(r'<select id="fo".*?</select>','<select id="fo" aria-label="'+('Gewichte' if de else 'Weights')+'">'+
        ''.join(f'<option value="{value}">{label}</option>' for value,label in zip(('','1','0'),options))+'</select>',controls)
    if found!=1:
        raise ValueError('Filter markup changed in 1.0')
    # One click: open models that start and fit the reader's memory, best first. Same sizes as the hardware filter.
    sizes=sorted({memory(MODELS[r['stem']]) for r in runs if r['ok'] and not r['cloud'] and MODELS.get(r['stem'],{}).get('files')})
    steps=[int(size) for size in re.findall(r'<option value="(\d+)">',re.search(r'<select id="fhw".*?</select>',controls).group(0)) if int(size)>=sizes[0]]
    buttons=''.join(f'<button type="button" data-hw="{size}" aria-pressed="false">{size} GB</button>' for size in steps)
    page+=f'''<div class="wrap"><div class="quick" role="group" aria-labelledby="quickt"><span id="quickt">{'Beste freie Modelle für' if de else 'Best open models for'}</span>{buttons}<button type="button" data-hw="cloud" aria-pressed="false">Cloud</button>
<p id="quickn" hidden>{f'Gemeint ist der Grafikspeicher, beim Mac der gemeinsame Speicher. MoE-Modelle dürfen größer sein: Ein Teil passt in den Arbeitsspeicher, dann laufen sie langsamer. Unter {sizes[0]} GB startete bisher keine Szene.' if de else f'This means graphics memory, or unified memory on a Mac. MoE models may be larger: part of them can sit in main memory, which makes them slower. So far no scene started below {sizes[0]} GB.'}</p></div></div>'''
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
                state='' if r['ok'] else (' aria-label="{0}, startet nicht" title="Startet nicht"' if de else ' aria-label="{0}, does not start" title="Does not start"').format(HARNESSES[r['h']])
                page+=f'<button type="button" data-i="{i}" aria-pressed="{str(i==0).lower()}"{state}><i class="dot {dot}"></i>{HARNESSES[r["h"]]}</button>'
            page+='</div>'
        page+=''.join(panel(r,de,i>0,ranks) for i,r in enumerate(group))+'</article>\n'
    page+=classic[classic.index('</div><p class="empty" id="none"'):classic.index('</main>')+7]
    dialogs=classic[classic.index('<dialog id="em"'):classic.index('<script src="compare.js')]
    page=page.replace('loading="lazy"', 'fetchpriority="high"', 1)
    if len(runs)<=6:
        page=page.replace('loading="lazy"', 'loading="eager"')
    return page+dialogs+'<script src="../compare.js"></script><script src="../gallery.js"></script>'


def external_hosts(folder):
    pattern = re.compile(r'''(?:src\s*=\s*|<link[^>]*?href\s*=\s*|from\s*|(?:fetch|import)\s*\(\s*|:\s*)["']https?://([^/"'\s]+)/''')
    hosts=set()
    # A page that ships its own three.js names the CDN copy only as a fallback, so that URL does not count.
    page=(OUT/'g'/folder/'index.html').read_text(errors='replace')
    own=[s for s in re.findall(r'<script[^>]*\ssrc=["\'](?!https?:|//)([^"\']*three[^"\'/]*\.js)["\']',page) if (OUT/'g'/folder/s).is_file()]
    fallback=re.compile(r'https?://[^"\'\s]+/three(?:\.module)?(?:\.min)?\.js')
    for path in (OUT/'g'/folder).rglob('*'):
        if path.suffix.lower() in {'.html','.css','.js','.mjs'}:
            text=path.read_text(errors='replace')
            hosts.update(pattern.findall(fallback.sub('',text) if own else text))
    # Loopback addresses come from the model's own test scripts, never from the scene.
    return sorted(h for h in hosts - {'www.w3.org','giraffebench.net'} if not re.match(r'(localhost|127\.|\[::1\])', h))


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
    (OUT/'embed.html').write_text(template.replace('logo-dark.png','../logo-dark.png'))
    for directory in [ROOT,OUT]:
        # file:// cannot reliably fetch adjacent JSON. Use a generated script only there.
        (directory/'embed-local.js').write_text('window.embedCatalog='+ (directory/'embed.json').read_text().strip()+';\n')


def thumbnails(runs):
    # Small stills for the ranking table: 99 full pictures would be about 10 MB.
    small=OUT/'bilder/klein'
    small.mkdir(exist_ok=True)
    for r in runs:
        source,target=OUT/'bilder'/f"{r['folder']}.jpg",small/f"{r['folder']}.jpg"
        if r['ok'] and source.is_file() and not target.exists():
            subprocess.run(['sips','-Z','240','-s','formatOptions','70',source,'--out',target],check=True,stdout=subprocess.DEVNULL)


def duel_page(lang, live, runs):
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
    # Ranking table of 2.0: a still, coding time and cost next to every run.
    def swap(old, new):
        nonlocal body
        if body.count(old)!=1:
            raise ValueError(f'Ranking markup changed in 1.0: {old[:60]}')
        body=body.replace(old,new)
    time,cost,local=tr('Zeit','Time'),tr('Kosten','Cost'),tr('lokal','local')
    facts={r['folder']:[duration(r),money(r['cost'],de) if r['cloud'] and r.get('cost') is not None else local if not r['cloud'] else '–',
                        round(r['cost'],5) if r['cloud'] and r.get('cost') else None] for r in runs if r['ok']}
    first={}
    for r in runs:
        if r['ok']:
            first.setdefault(r['stem'],r['folder'])
    swap('var BY=',f'var FACTS={json.dumps(facts,ensure_ascii=False)},FIRST={json.dumps(first)};\nvar BY=')
    head=re.search(r'<table id="durt"><thead><tr>(.*?)</tr>',body).group(1)
    swap(head,head+f'<th class="rx">{time}</th><th class="rx">{cost}</th>')
    swap("return '<tr'+(x.prov?' class=\"prov\"':'')+'><td>'+rk+'</td><td><a href=",
         "var fo=x.folder||FIRST[x.stem],fx=M?null:FACTS[x.folder];\n  return '<tr'+(x.prov?' class=\"prov\"':'')+'><td>'+rk+'</td><td><div class=\"rm\">'+(fo?'<img src=\"bilder/klein/'+encodeURIComponent(fo)+'.jpg\" alt=\"\" loading=\"lazy\" width=\"96\" height=\"54\">':'')+'<div><a href=")
    swap("T.prov+'</span>':'')+'</td>","T.prov+'</span>':'')+(fx?'<small class=\"rs\">'+esc(fx[0]+' · '+fx[1])+'</small>':'')+'</div></div></td>")
    swap("num(x.n)+'</td></tr>'","num(x.n)+'</td>'+(M?'':'<td class=\"rx\">'+esc(fx?fx[0]:'–')+'</td><td class=\"rx\">'+esc(fx?fx[1]:'–')+'</td>')+'</tr>'")
    swap('<div class="cw" id="durw"','''<figure class="value" id="value" hidden><h3>'''+tr('Was kostet eine gute Giraffe?','What does a good giraffe cost?')+'</h3><p>'+tr(
        'Jeder Punkt ist ein Cloud-Lauf. Auf der orangen Linie liegen die Läufe, zu denen es keinen gibt, der zugleich billiger und besser ist. Lokale und kostenlose Läufe fehlen hier. <a href="de.html#hw=24&amp;ok=1&amp;or=1&amp;s=score%3A-1">Freie Modelle für den eigenen Rechner</a>',
        'Every dot is a cloud run. The orange line connects the runs that no other run beats on both cost and points. Local and free runs are not shown. <a href="index.html#hw=24&amp;ok=1&amp;or=1&amp;s=score%3A-1">Open models for your own computer</a>')+
        '</p><div class="vplot"><div class="tip" hidden></div></div></figure><script src="ranking-chart.js"></script>\n<div class="cw" id="durw"')
    label=re.search(r'<button type="button" id="dubm"[^>]*>.*?</button></div>',body).group(0)
    swap(label,label+f'<button type="button" id="duop" class="duop" aria-pressed="false">{tr("Nur Open Weights","Open weights only")}</button>')
    # The filter hides rows; ranks stay those of the whole table.
    swap("$('dubr').onclick=","var ROWS=null;function openOnly(){var on=$('duop').getAttribute('aria-pressed')==='true';$('durt').classList.toggle('openonly',on);valueChart(ROWS&&ROWS.filter(function(x){return !on||x.open}),FACTS,MAIN)}\n$('duop').onclick=function(){this.setAttribute('aria-pressed',this.getAttribute('aria-pressed')!=='true');openOnly()};\n$('dubr').onclick=")
    swap("return '<tr'+(x.prov?' class=\"prov\"':'')+'>","return '<tr class=\"'+(x.prov?'prov ':'')+(x.open?'':'shut')+'\">")
    swap("$('durw').hidden=!d.rows.length;","ROWS=M?null:d.rows;openOnly();$('durt').classList.toggle('bymodel',M);$('durw').hidden=!d.rows.length;")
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
    parser.add_argument('--ranking',action='store_true',help='refresh tools/v2-ranking.json from the live ranking first')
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
    if args.ranking:
        fetch_ranking()
    thumbnails(runs)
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
             'pi und OpenCode sind die Werkzeuge, mit denen das Modell programmiert. Wechsle im Vorschaubild zwischen beiden Läufen. Ein grüner Punkt heißt nur, dass die Szene startet, ein rotes Kreuz, dass keine brauchbare Szene entstand.',
             'pi and OpenCode are the tools the model uses to write code. Switch between runs in the preview. A green dot only means the scene starts, a red cross that no usable scene came out.'),
            ('Die Rangliste', 'The ranking',
             'Nur die Stimmen aus den 2.0-Duellen zählen für diese Rangliste. Die Ergebnisse der laufenden Giraffe aus 1.0 bleiben getrennt.',
             'Only votes from 2.0 duels count towards this ranking. The 1.0 walking giraffe results stay separate.')
        ]
        measured = [
            ('Coding-Zeit', 'Coding time',
             'Die Uhr läuft vom Absenden des Prompts bis zum Ende des Laufs. Wartezeiten beim Anbieter und die eigenen Tests des Modells zählen mit.',
             'The clock runs from sending the prompt to the end of the run. Waiting for the provider and the model’s own tests are included.'),
            ('Tempo', 'Speed',
             'Ausgabe-Tokens inklusive Reasoning, geteilt durch die gesamte Coding-Zeit. Der Wert liegt deshalb unter dem reinen Generierungstempo eines Modells.',
             'Output tokens including reasoning, divided by the whole coding time. The figure is therefore lower than a model’s pure generation speed.'),
            ('Tokens', 'Tokens',
             'Bei jeder Anfrage schickt das Werkzeug den bisherigen Verlauf erneut mit. Das meiste davon kommt aus dem Cache, deshalb sind die Summen so hoch. Neue Tokens sind alle ohne Cache.',
             'With every request the tool sends the whole history again. Most of it comes from the cache, which is why the totals are so high. New tokens are those without the cache.'),
            ('Kosten', 'Cost',
             'Bei Cloud-Modellen steht der Betrag, den OpenRouter für den Lauf abgerechnet hat. Bei lokalen Modellen nennen die Details, wo möglich, was derselbe Lauf bei OpenRouter gekostet hätte.',
             'For cloud models this is the amount OpenRouter billed for the run. For local models the details show, where possible, what the same run would have cost on OpenRouter.'),
            ('Cloud und lokal', 'Cloud and local',
             'Cloud-Modelle laufen über OpenRouter, der Anbieter steht in den Details. Lokale Modelle laufen auf eigener Hardware. Der Speicherbedarf ist geschätzt: Größe der Modelldateien plus zehn Prozent, mindestens 1,5 GB.',
             'Cloud models run via OpenRouter; the details name the provider. Local models run on our own hardware. Memory is an estimate: size of the model files plus ten percent, at least 1.5 GB.'),
            ('Thinking', 'Thinking',
             'Bei Cloud-Modellen schicken wir keine Einstellung mit. Es gilt die Voreinstellung des Modells.',
             'We send no setting for cloud models, so the model’s default applies.'),
            ('Erscheinungsdatum', 'Release date',
             'Bei Cloud-Modellen zählt der Tag, an dem das Modell bei OpenRouter erschien.',
             'For cloud models this is the day the model was added to OpenRouter.'),
            ('Punkte und Platz', 'Points and rank',
             'Im Duell stehen zwei Szenen nebeneinander, die Namen erscheinen erst nach der Stimme. Aus allen Stimmen zugleich berechnen wir die Punkte (Bradley-Terry-Modell). Unter 50 Duellen gilt ein Platz als vorläufig, dann steht dort ein Bereich. Die Karten in der Galerie zeigen den Stand vom {d}, die Rangliste ist immer aktuell.',
             'A duel shows two scenes side by side and reveals the names only after the vote. We calculate the points from all votes at once (Bradley–Terry model). With fewer than 50 duels a rank is provisional and shown as a range. The gallery cards show the ranking as of {d}; the ranking page is always current.')
        ]
        stand=long_date(ranking()['date'],de)
        measures=''.join(f'<div><h3>{item[not de]}</h3><p>{item[2+int(not de)].replace("{d}",stand)}</p></div>' for item in measured)
        measures=f'<section class="measured"><h2>{"So messen wir" if de else "How we measure"}</h2><div>{measures}</div></section>'
        explanation=''.join(f'<h3>{item[not de]}</h3><p>{item[2+int(not de)]}</p>' for item in guide)
        info=f'''<main class="wrap"><section class="intro"><div><h2>{'Methodik' if de else 'Methodology'}</h2><p>{intro}</p></div></section>
<div class="opening"><section>{explanation}<a href="{home}">{'Zur Galerie' if de else 'Explore the gallery'}</a></section>{prompt(de)}</div>{measures}</main>'''
        for index, content in enumerate([gallery(lang,runs),duel_page(lang,args.live_duel,runs),info]):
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
