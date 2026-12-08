import json, re, sys
import os
S=os.path.dirname(os.path.abspath(__file__))
A=os.path.join(S,'..','eval')
ids=json.load(open(f'{S}/ids.json'))
chat=json.load(open(f'{S}/extraction-chat.json'))
chat_by_id={ids[int(k)-1]:[dict(p,confidence=1,measure_candidates=[]) for p in v] for k,v in chat.items()}
def mock(set_):
  d=json.load(open(f'{A}/results/mock-{set_}.json'))
  return {r['id']:[p for p in r['proposals'] if p['confidence']>=0.6] for r in d['raw']}
mocks={**mock('tuning'),**mock('holdout')}
def match(p,e,strict):
  if p['type']!=e['type'] or p.get('measure') not in e['measures']: return False
  if p.get('measure') is None and not all(c in (p.get('measure_candidates') or []) for c in e.get('cands',[])): return False
  if strict and e.get('content') and not re.search(e['content'],p.get('content',''),re.I): return False
  return True
def score(props,set_,strict):
  items=json.load(open(f'{A}/{set_}.json'))['items']
  pop=cor=exp=fnd=neg=negs=0; miss=[];fal=[]
  for it in items:
    k=props.get(it['id'],[])
    pop+=len(k)
    if it['kind']=='negative':
      neg+=1; negs+= not k
      if k: fal.append(f"{it['id']} \"{it['say']}\" -> {[(p['type'],p.get('measure'),p.get('content')) for p in k]}")
      continue
    used=[]
    for e in it['expect']:
      exp+=1
      h=next((p for p in k if not any(p is u for u in used) and match(p,e,strict)),None)
      if h is not None: used.append(h); fnd+=1
      else: miss.append(f"{it['id']} \"{it['say']}\" wanted {e['type']}@{e['measures']} got {[(p['type'],p.get('measure'),p.get('content')) for p in k]}")
    cor+=len(used)
    for p in k:
      if not any(p is u for u in used): fal.append(f"{it['id']} extra {(p['type'],p.get('measure'),p.get('content'))}")
  return dict(neg=f'{negs}/{neg}',prec=round(100*cor/pop) if pop else 100,recall=round(100*fnd/exp),miss=miss,fal=fal)
for set_ ,name in [('extraction','tuning'),('extraction-holdout','holdout')]:
  for who,props in [('chat',chat_by_id),('mock',mocks)]:
    for strict in [True,False]:
      r=score(props,set_,strict)
      print(f"{name:8} {who:5} {'strict' if strict else 'type+bar'}: negatives silent {r['neg']}, precision {r['prec']}%, recall {r['recall']}%")
      if who=='chat' and not strict:
        print('   misses:\n     '+'\n     '.join(r['miss'])); print('   false:\n     '+'\n     '.join(r['fal']))
