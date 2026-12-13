import json,glob,statistics,sys
for tag in sys.argv[1:]:
  for m in ['default','max']:
    rs=[]
    for f in glob.glob(f'/workspace/df-release-bal/{tag}_{m}_*.json'):
      try: rs.append(json.load(open(f)))
      except Exception: pass
    if rs: print(tag,m,len(rs),'thrWin%',round(100*sum(r['thrWin'] for r in rs)/len(rs)),'medNights',statistics.median(r['nights'] for r in rs),'ends',sorted(r['end'] for r in rs),'vPeak',statistics.median(r.get('vampsPeak',r.get('vamps',0)) for r in rs))
