import re,json,io,segno,datetime,os
R='local-preview/mocks/project/' # run from the repo root: python3 art/mocks/gen.py (needs segno)
html=open('art/look.html').read()
IC={m[0]:m[1] for m in re.findall(r'<symbol id="(\w+)" viewBox="0 0 24 24">(.*?)</symbol>',html)}
IC['tv']='<path d="M3 5h18v12H3zM8 21h8M12 17v4"/>'; IC['bot']='<path d="M5 9h14v10H5zM12 5v4M9 13v2M15 13v2M2.500 13v3M21.500 13v3"/>'; IC['x']='<path d="m6 6 12 12M18 6 6 18"/>'; IC['cup']='<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 5H4.500c0 3.500 1.500 5 3.500 5M16 5h3.500c0 3.500-1.500 5-3.500 5M12 14v4M8.500 20h7"/>'; IC['wait']='<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'
def ic(n,s=24,c='currentColor'):
    return f'<svg aria-hidden="true" viewBox="0 0 24 24" style="width: {s}px; height: {s}px; flex: none; fill: none; stroke: {c}; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; color: {c}">'+re.sub(r'<(path|circle)([^>]*?)/>',r'<\1\2></\1>',IC[n])+'</svg>'
B='/_blob/'; IMG=dict(f='7d373ccb5badf882d5722da775ea5a18',fz='84883c78edc636e718eac866b2951d6f',m='f8fa6d8d92d0f6155d5570f236c11e88',mz='1f8a0ed62d96d942d50cb26ee4bd1fe1',cure='3e9659066611249ff3c15d84b199f09c',lunge='b3dce4b9eaee1d7ec20a195c575b76f0',ff='79b0aef1f8e90576f79711843c92bc5a',fm='7ae45c9a71c3b2a4b3ccb8f1356c15f3')
IMG={k:B+v for k,v in IMG.items()}
BG,UP,LN,INK,DIM,TEAL,RED='#0b0d0c','#171b19','#333a37','#ebe6da','#a5aaa2','#6fd0c5','#e8675c'
H="font-family: 'Barlow Condensed', Barlow, sans-serif; font-weight: 600; line-height: 1.05; margin: 0"
def h(t,s,tag='h1',x=''): return f'<{tag} style="{H}; font-size: {s}px; {x}">{t}</{tag}>'
def p(t,s=16,c=DIM,x=''): return f'<p style="margin: 0; font-size: {s}px; line-height: 1.4; color: {c}; {x}">{t}</p>'
def col(g,*a,x=''): return f'<div style="display: flex; flex-direction: column; gap: {g}px; {x}">'+'\n'.join(a)+'</div>'
def row(g,*a,x=''): return f'<div style="display: flex; align-items: center; gap: {g}px; {x}">'+'\n'.join(a)+'</div>'
def btn(t,to=None,i=None,k='',hh=56,x=''):
    st={'main':f'background: {INK}; color: #141613; border: 1px solid {INK}','cure':f'background: {UP}; color: {TEAL}; border: 1px solid {TEAL}','bare':f'background: none; color: {DIM}; border: 1px solid transparent'}.get(k,f'background: {UP}; color: {INK}; border: 1px solid {LN}')
    s=f'{st}; box-sizing: border-box; border-radius: 12px; min-height: {hh}px; padding: 0 16px; display: flex; align-items: center; justify-content: center; gap: 10px; font: 600 17px/1.2 Barlow, system-ui, sans-serif; text-decoration: none; {x}'
    b=(ic(i) if i else '')+f'<span>{t}</span>'
    return f'<a href="{to}.dc.html" style="{s}">{b}</a>' if to else f'<button type="button" style="{s}">{b}</button>'
def qr(size,data='https://cold-hands.aroncreates.com/r/KXPM'):
    q=segno.make(data,error='m'); m=[list(r) for r in q.matrix]; n=len(m)+8
    d=''.join(f'M{x+4} {y+4}h1v1h-1z' for y,r in enumerate(m) for x,v in enumerate(r) if v)
    return f'<svg role="img" aria-label="QR code" viewBox="0 0 {n} {n}" shape-rendering="crispEdges" style="width: {size}px; height: {size}px; flex: none; background: #f4f0e6; border-radius: 12px"><path d="{d}" fill="#0b0d0c"></path></svg>'
def pill(t,i,c=DIM,s=15): return row(6,ic(i,18,c),f'<span style="font-size: {s}px; color: {c}">{t}</span>')
def bg(src,pos='50% 0',shade='linear-gradient(transparent 45%, rgba(7,9,8,.85) 66%, #070908 80%)'):
    return f'<img src="{src}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: {pos}"><div style="position: absolute; inset: 0; background: {shade}"></div>'
out={}
def board(name,title,body,w=390,hh=844,pad='28px 16px 20px',base=BG):
    out[name]=(title,w,hh); os.makedirs(R,exist_ok=True)
    open(R+name+'.dc.html','w').write(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600&amp;family=Barlow:wght@400;500;600&amp;display=swap" rel="stylesheet">
<style>
body{{margin:0}}
a{{color:{INK}}}a:hover{{filter:brightness(1.12)}}
</style>
</helmet>
<div style="position: relative; width: {w}px; height: {hh}px; box-sizing: border-box; padding: {pad}; overflow: hidden; background: {base}; color: {INK}; font: 16px/1.4 Barlow, system-ui, sans-serif; display: flex; flex-direction: column; gap: 14px">
{body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{hh}}}}}'>
class Component extends DCLogic {{
renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
''')
REL='position: relative; '
SP='<div style="flex: 1"></div>'
def li(name,right,face=None,top=True,you=False):
    a=f'<img src="{IMG["f"+face]}" alt="" style="width: 40px; height: 40px; border-radius: 10px; object-fit: cover; flex: none">' if face else ic('hand',22,DIM)
    return row(12,a,f'<span style="flex: 1; font-weight: 500">{name}{" <span style=&quot;&quot;></span>" if 0 else ""}</span>',right,x=f'min-height: 52px; {"border-top: 1px solid "+LN if top else ""}')
# ---- phones
board('Main','Home',bg(IMG['mz'],shade='linear-gradient(rgba(7,9,8,.1) 40%, rgba(7,9,8,.88) 60%, #070908 74%)')+SP+col(12,h('Cold Hands',64),p('Touch someone every round. Someone is already dead.',18,INK),btn('Create a game','Join',None,'main',x='margin-top: 8px'),
 row(8,f'<label for="code" style="position: absolute; width: 1px; height: 1px; overflow: hidden">Game code</label><input id="code" placeholder="Game code" style="flex: 1; min-width: 0; box-sizing: border-box; height: 56px; border-radius: 12px; border: 1px solid {LN}; background: {UP}; color: {INK}; font: 500 17px Barlow, sans-serif; padding: 0 16px">',btn('Join','Join')),
 row(8,btn('Use as TV','TvPair','tv','bare',48,'flex: 1; padding: 0'),btn('How to play',None,None,'bare',48,'flex: 1; padding: 0')),p('5 to 12 players, about 20 minutes',14,DIM,'text-align: center'),x=REL))
def who(k,t,on): return f'<button type="button" aria-pressed="{str(on).lower()}" style="flex: 1; padding: 0; overflow: hidden; border-radius: 12px; border: 2px solid {INK if on else LN}; background: {UP}; color: {INK}; font: 600 17px Barlow, sans-serif"><img src="{IMG[k]}" alt="" style="display: block; width: 100%; height: 188px; object-fit: cover; opacity: {1 if on else .55}"><span style="display: flex; align-items: center; justify-content: center; gap: 8px; height: 52px">{ic("ok",22) if on else ""}<span>{t}</span></span></button>'
board('Join','Join and pick a character',row(0,h('Join game KXPM',32),x='justify-content: space-between')+col(8,'<label for="name" style="font-weight: 600">Your name</label>',f'<input id="name" value="Dóri" style="box-sizing: border-box; width: 100%; height: 56px; border-radius: 12px; border: 1px solid {LN}; background: {UP}; color: {INK}; font: 500 18px Barlow, sans-serif; padding: 0 16px">')
 +col(8,'<span style="font-weight: 600">Your character</span>',row(8,who('ff','Woman',True),who('fm','Man',False)),p('Only for looks. It says nothing about who is a zombie.',15))+SP
 +col(10,row(12,ic('eye',28),p('Your phone will hold a secret. Keep your screen to yourself.',16,INK),x=f'background: {UP}; border: 1px solid {LN}; border-radius: 12px; padding: 16px'),btn('Join','Lobby',None,'main')))
P=[('Dóri','f'),('Bence','m'),('Márk','m'),('Zsófi','f'),('Ádám','m'),('Luca','f'),('Réka','f'),('Tomi','m')]
def chip(n,k,s=72): return f'<div style="text-align: center"><img src="{IMG["f"+k]}" alt="" style="display: block; width: 100%; height: {s}px; object-fit: cover; border-radius: 10px"><div style="font-size: 15px; font-weight: 500; margin-top: 4px">{n}</div></div>'
def seg(o,on): return '<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px">'+''.join(f'<button type="button" aria-pressed="{str(a==on).lower()}" style="height: 48px; border-radius: 12px; border: 1px solid {INK if a==on else LN}; background: {INK if a==on else UP}; color: {"#141613" if a==on else INK}; font: 600 17px Barlow, sans-serif">{a} min</button>' for a in o)+'</div>'
board('Lobby','Lobby, seen by the host',row(16,qr(116),col(2,p('Game code',15),h('KXPM',52),p('Scan to join',15)))
 +row(8,h('8 players',26,'h2'),p('Up to 12',15),x='justify-content: space-between; align-items: baseline')+'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px 8px">'+''.join(chip(*a) for a in P)+'</div>'
 +row(8,btn('Add a bot',None,'bot','',48,'flex: 1; padding: 0'),btn('Connect TV','TvPair','cam','',48,'flex: 1; padding: 0'))+col(8,'<span style="font-weight: 600">Round length</span>',seg([3,5,10,15],5))+SP+col(8,p('With 8 players, 2 start as zombies.',15,DIM,'text-align: center'),btn('Start the game','Round',None,'main')))
def top(r='Round 2 of 3',s='6 players still need a touch',t='3:42'): return row(0,col(2,h(r,30),p(s,16)),f'<div style="{H}; font-size: 58px; font-variant-numeric: tabular-nums">{t}</div>',x='justify-content: space-between; align-items: flex-end')
def cure(to='Cured',s='You have one dose'): return btn(f'<span style="display: block; font-size: 19px">Use antidote</span><span style="display: block; font-size: 14px; font-weight: 400; color: {DIM}">{s}</span>',to,'syringe','cure',72,'justify-content: flex-start; text-align: left')
def role(to): return btn(f'<span style="display: block; {H}; font-size: 26px">Your role</span><span style="display: block; font-weight: 400; font-size: 15px; color: {DIM}">Hold to look</span>',to,'eye','',88,'justify-content: flex-start; text-align: left; gap: 16px')
ask=lambda n,to=None: btn('Ask',to,None,'',44,'padding: 0 20px')
board('Round','Round',top()+role('RoleHuman')+cure()+row(8,btn('Scan','Covered','cam','main',56,'flex: 1; padding: 0'),btn('My code','MyCode','qr','',56,'flex: 1; padding: 0'))
 +col(0,li('Bence',row(10,pill('Safe','ok'),ask('','Point')),'m'),li('Márk',ask(''),'m'),li('Zsófi',pill('Already touched','ok'),'f'),li('Ádám',ask(''),'m'),li('Luca',ask(''),'f'),li('Réka',ask(''),'f'),li('Tomi',ask('','Request'),'m')))
def held(img,t,s,extra=''): return bg(IMG[img])+SP+col(6,h(t,44),p(s,18,INK,'min-height: 50px'),x=REL+'text-align: center')+col(8,btn('Hold to look','Round','eye','',84,f'border-color: {INK}; font-size: 19px'),x=REL)
board('RoleHuman','Your role, human',held('f','You are human','1 point so far. Touch other humans to score more.'))
board('RoleZombie','Your role, zombie',held('fz','You are a zombie','Every human you touch turns. If no humans are left, the first zombies win.'))
board('MyCode','My code',row(0,h('My code',32),btn('Close','Round','x','bare',48,'padding: 0'),x='justify-content: space-between')+SP+col(20,qr(300,'https://cold-hands.aroncreates.com/r/KXPM/t/5f1c09ab37de4e20'),col(6,h('Let someone scan this',30,'h2'),p('It counts as a touch for both of you. The code changes after every touch.',17)),x='align-items: center; text-align: center')+SP+row(0,p('Round 2 of 3',16),f'<span style="{H}; font-size: 34px">3:36</span>',x=f'justify-content: space-between; border-top: 1px solid {LN}; padding-top: 12px'))
board('Request','Someone wants to touch you',bg(IMG['m'],shade='linear-gradient(rgba(7,9,8,.15) 35%, rgba(7,9,8,.9) 60%, #070908 72%)')+SP+col(8,h('Tomi wants to touch you',40),p('You both see the result, each on your own phone. You can touch each player only once per game.',17,INK),x=REL+'text-align: center')+col(8,btn('Touch','Covered','hand','main',64),btn('Not now','Round',None,'',56),p('Expires in 24 seconds',15,DIM,'text-align: center'),x=REL))
board('Covered','Result, still covered',SP+col(12,row(0,ic('hand',96,LN),x='justify-content: center'),h('You touched Tomi',44),p('Shield your screen from the others.',18),x='text-align: center')+SP+btn('Hold to look','Infected','eye','',84,'font-size: 19px')+btn('Done','Round',None,'bare',48),base='#070908')
board('Infected','Result, infected',bg(IMG['fz'])+SP+col(6,h('You are infected',44),p('You have 1 min 40 s to use your antidote.',18,INK,'min-height: 50px'),x=REL+'text-align: center')+col(8,btn('Hold to look','Covered','eye','',84,f'border-color: {INK}; font-size: 19px'),btn('Done','Lull',None,'bare',48),x=REL))
board('Point','Result, human',bg(IMG['f'])+SP+col(6,h('Human. +1 point',44),p('Bence gets a point too.',18,INK,'min-height: 50px'),x=REL+'text-align: center')+col(8,btn('Hold to look','Round','eye','',84,f'border-color: {INK}; font-size: 19px'),btn('Done','Round',None,'bare',48),x=REL))
board('Cured','Result, cured',bg(IMG['cure'])+SP+col(6,h('You are human again',44),p('Your dose is gone. Next time there is no way back.',18,INK,'min-height: 50px'),x=REL+'text-align: center')+col(8,btn('Hold to look','Report','eye','',84,f'border-color: {INK}; font-size: 19px'),btn('Done','Report',None,'bare',48),x=REL))
board('Lull','Hands off',SP+col(10,h('Hands off',52),p('Round 2 is over. No more touching.',18),f'<div style="{H}; font-size: 150px; font-variant-numeric: tabular-nums">0:18</div>',p('Last chance to use your antidote before the head count.',18,INK),x='text-align: center')+SP+role('RoleHuman')+cure('Cured'))
def bar(hu,z,s): 
    c=lambda k,n,cl:''.join(ic(k,s,cl) for _ in range(n)); return f'<div style="display: grid; grid-template-columns: repeat(4, {s}px); gap: 14px; justify-content: center">{c("human",hu,INK)}{c("zombie",z,RED)}</div>'
def count(hu,z,s): return row(40,col(0,f'<span style="{H}; font-size: {s}px">{hu}</span>',p('humans',20,INK)),col(0,f'<span style="{H}; font-size: {s}px; color: {RED}">{z}</span>',p('zombies',20,INK)),x='justify-content: center; text-align: center')
board('Report','Head count',p('After round 2',18,DIM,'text-align: center')+SP+count(5,3,150)+bar(5,3,54)+col(6,p('Same as after round 1.',18,INK),x='text-align: center; margin-top: 12px')+SP+btn('Round 3 starts in 12 seconds','GameOver',None,'bare',48)+btn('Your role','RoleHuman','eye','',64))
F=[('Zsófi','f',3,'human','Wins'),('Bence','m',3,'human','Wins'),('Dóri','f',2,'human','Cured in round 2'),('Ádám','m',2,'human','Cured in round 1'),('Márk','m',2,'zombie','Infected by Luca'),('Luca','f',0,'zombie','Infected by Tomi'),('Réka','f',0,'zombie','Zombie from the start'),('Tomi','m',0,'zombie','Zombie from the start')]
def res(n,k,pt,r,note,s=56): 
    return row(12,f'<img src="{IMG["f"+k]}" alt="" style="width: 42px; height: 42px; border-radius: 10px; object-fit: cover; flex: none">',f'<span style="flex: 1; line-height: 1.25"><span style="display: block; font-weight: 600">{n}</span><span style="display: block; font-size: 14px; color: {DIM}">{note}</span></span>',ic('cup',22,TEAL) if note=='Wins' else '',ic(r,24,RED if r=='zombie' else INK),f'<span style="{H}; font-size: 28px; width: 24px; text-align: right">{pt}</span>',x=f'min-height: {s}px; border-top: 1px solid {LN}')
board('GameOver','Game over',col(6,h('Zsófi and Bence win',40),p('4 humans survived. The most points wins.',17))+col(0,*[res(*a) for a in F])+SP+col(8,btn('Play again','Lobby',None,'main'),row(8,btn('See every touch',None,None,'',48,'flex: 1; padding: 0'),btn('Leave','Main',None,'',48,'flex: 1; padding: 0'))))
# ---- TV
T=dict(w=1280,hh=720,pad='48px 56px')
board('TvPair','TV, waiting for a game',bg(IMG['lunge'],'50% 0','linear-gradient(90deg, #070908 22%, rgba(7,9,8,.75) 45%, rgba(7,9,8,0) 72%)')+col(24,h('Cold Hands',84),qr(260,'https://cold-hands.aroncreates.com/tv/7Q4M'),col(6,h('Scan with the host&#39;s phone',34,'h2'),p('In the lobby, tap Connect TV. Or type 7Q4M.',22,INK)),x=REL+'width: 520px'),**T)
board('TvLobby','TV, lobby',row(56,col(14,qr(320),h('KXPM',88,'h2','text-align: center'),p('Scan to join',22,INK,'text-align: center')),col(26,h('8 players are in',56),'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 22px 18px">'+''.join(chip(a,b,130).replace('font-size: 15px','font-size: 22px') for a,b in P)+'</div>',p('5 minutes a round. 2 of you start as zombies.',22),x='flex: 1; min-width: 0'),x='height: 100%'),**T)
def tvp(n,k,ok): return f'<div style="display: flex; align-items: center; gap: 14px; background: {UP}; border: 1px solid {LN}; border-radius: 14px; padding: 12px"><img src="{IMG["f"+k]}" alt="" style="width: 72px; height: 72px; border-radius: 10px; object-fit: cover; flex: none; opacity: {1 if ok else .6}"><div><div style="font-size: 26px; font-weight: 600">{n}</div>{pill("Safe" if ok else "Needs a touch","ok" if ok else "wait",TEAL if ok else INK,18)}</div></div>'
board('TvRound','TV, round',row(0,h('Round 2 of 3',56),row(16,p('After round 1:',24),row(8,ic('human',34),f'<span style="font-size: 30px; font-weight: 600">5</span>'),row(8,ic('zombie',34,RED),f'<span style="font-size: 30px; font-weight: 600">3</span>')),x='justify-content: space-between')
 +f'<div style="{H}; font-size: 240px; line-height: .95; text-align: center; font-variant-numeric: tabular-nums">3:42</div>'+SP+p('6 players still need a touch. Miss a round and you turn.',26,INK,'text-align: center')+SP+'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px">'+''.join(tvp(a,b,a in('Bence','Zsófi')) for a,b in P)+'</div>',**T)
board('TvReport','TV, head count',p('After round 2',30,DIM,'text-align: center')+SP+count(5,3,260)+row(20,*[ic('human',72) for _ in range(5)],*[ic('zombie',72,RED) for _ in range(3)],x='justify-content: center')+SP+p('Round 3 starts in 12 seconds',26,INK,'text-align: center'),**T)
def tr(a): return res(*a,s=62).replace('width: 42px; height: 42px','width: 48px; height: 48px').replace('font-size: 14px','font-size: 18px').replace('font-weight: 600">','font-weight: 600; font-size: 22px">',1)
board('TvOver','TV, game over',row(56,col(18,row(14,*[f'<img src="{IMG[k]}" alt="" style="flex: 1; min-width: 0; width: 0; height: 330px; object-fit: cover; border-radius: 14px">' for k in('ff','fm')]),h('Zsófi and Bence win',60),p('3 points each. 4 humans survived.',26,INK),x='flex: 1; min-width: 0'),col(0,*[tr(a) for a in F],x='flex: 1; min-width: 0'),x='height: 100%'),**T)
# ---- index
rows=[('Before the game',['Main','Join','Lobby']),('Playing a round',['Round','RoleHuman','RoleZombie','MyCode','Request']),('A touch, seen only while you hold',['Covered','Infected','Point','Cured']),('Between rounds and the end',['Lull','Report','GameOver']),('On the TV',['TvPair','TvLobby','TvRound','TvReport','TvOver'])]
boards={};notes={};y=0;order=[]
for i,(t,ns) in enumerate(rows):
    x=0
    for n in ns:
        ti,w,hh=out[n]; boards[n+'.dc.html']=dict(x=x,y=y,w=w,h=hh,title=ti,is_interactive=True) if not n.startswith('Tv') else dict(x=x,y=y,w=w,h=hh,title=ti); order.append(n+'.dc.html'); x+=w+80
    notes[f't{i}']=dict(x=0,y=y-240,text=t,kind='title1',maxW=x-80); y+=hh+400
assert set(out)=={n for _,ns in rows for n in ns}
json.dump(dict(v=3,createdOnFiles=dict(v=1,at=datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')),title='Cold Hands screens',launch=dict(view='canvas'),pages=[],boards=boards,order=order,notes=notes,designSystems=[]),open(R+'canvas.json','w'),ensure_ascii=False,indent=1)
print(len(out))
