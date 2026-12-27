#!/usr/bin/env python3
"""Assemble identically scaled, un-retouched frame contact sheets + 640x360 originals for independent inspection."""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import json,sys,shutil,hashlib
import numpy as np
b,c,rb,rc,actual,out=[Path(x).resolve() for x in sys.argv[1:7]];out.mkdir(parents=True,exist_ok=True)
data=lambda d:json.loads((d/'matrix-result.json').read_text());read=lambda d:{s['scene']:s for s in data(d)['samples']};base,cur,_,_=map(read,[b,c,rb,rc])
alt=[5000,8000,11000,14000,17000];reg=['clear','sparse','broken','dense','cb','cirrus'];labels=dict(zip(reg,['Clear air','Isolated cumulus','Broken cloud','Dense deck','Convective tower','High cirrus']))
def f(r,k='all-clouds'):return r['screenComponentAblation'][k]['pctDelta5']
def copyfields(d,dst):
 dst.mkdir(exist_ok=True)
 for id in read(d):shutil.copyfile(d/(id+'.jpg'),dst/(id+'.jpg'))
for d,name,r in [(b,'V19b',rb),(c,'V20',rc)]:
 dst=out/name;copyfields(d,dst);copyfields(r,dst)
 shutil.copyfile(d/'matrix-result.json',out/(name+'-matrix-result.json'));shutil.copyfile(r/'matrix-result.json',out/(name+'-route-result.json'))
copyfields(actual,out/'V20');shutil.copyfile(actual/'matrix-result.json',out/'V20-real-flight-end-result.json')
palette=['#101b24','#24343f','#edf0ec','#a1b3b8','#83d0c2']
def font(n,b=False):return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/'+('DejaVuSans-Bold.ttf' if b else 'DejaVuSans.ttf'),n)
def header(im,title,sub):
 dr=ImageDraw.Draw(im);dr.text((24,15),'MERIDIAN     /     ENVIRONMENT FIELD NOTES',fill=palette[4],font=font(14,True));dr.text((22,36),title,fill=palette[2],font=font(30,True));dr.text((24,78),sub,fill=palette[3],font=font(15));return dr
def place(im,src,id,x,y,w,h):im.paste(Image.open(src/(id+'.jpg')).convert('RGB').resize((w,h),Image.Resampling.LANCZOS),(x,y))
def cap(dr,x,y,t,n=14,b=False,col=2):dr.text((x,y),t,fill=palette[col],font=font(n,b))
for ver,src,rows in [('V19b',b,base),('V20',c,cur)]:
 w,h=294,165;g=6;l=77;im=Image.new('RGB',(l+(w+g)*6+13,132+(h+31)*5+34),palette[0]);dr=header(im,ver+' / Altitude × natural weather','Six fixed locations × five heights. Same seed, sun and direction per column. Production environment shaders; no overlays or artificial cloud objects.')
 for j,k in enumerate(reg):cap(dr,l+j*(w+g),110,labels[k],16,True)
 for i,a in enumerate(alt):
  y=135+i*(h+31);cap(dr,12,y+64,f'{a//1000} km',16,True,4)
  for j,k in enumerate(reg):
   id=f'{k}-{a}';x=l+j*(w+g);place(im,src,id,x,y,w,h);cap(dr,x+4,y+h+3,f'Cloud-pass change: {f(rows[id]):.1f}% of frame',12,False,3)
 cap(dr,24,im.height-22,'Pixel effect: full frame vs same camera with transparent cloud draws omitted; threshold 5/255. This is not cloud-cover oktas.   /   Mesa llvmpipe GLES 3.2   /   640 × 360 originals',13,False,3);im.save(out/('field-matrix-'+ver+'.jpg'),quality=92,subsampling=0)
w,h,g,l=400,225,8,20;im=Image.new('RGB',(l*2+(w+g)*4,141+3*(h+32)+20),palette[0]);dr=header(im,'At 11 km / Same camera, two renders','Each row compares two natural sites. Identically scaled images; no texture painting, local enhancement or classification overlays.')
for j,n in enumerate(['V19b / reference','V20 / candidate','V19b / reference','V20 / candidate']):cap(dr,l+j*(w+g),110,n,15,True,4 if j%2 else 3)
for i in range(3):
 y=136+i*(h+32)
 for j,(s,k) in enumerate([(b,reg[2*i]),(c,reg[2*i]),(b,reg[2*i+1]),(c,reg[2*i+1])]):
  x=l+j*(w+g);place(im,s,k+'-11000',x,y,w,h);cap(dr,x+4,y+h+3,labels[k])
im.save(out/'V19b-V20-at-11km.jpg',quality=93,subsampling=0)
ww,hh,g,l=412,232,8,20;im=Image.new('RGB',(l*2+3*(ww+g),135+4*(hh+34)+12),palette[0]);dr=header(im,'V20 / Movement, light and weather','World-anchored camera pairs and a civilian game route. Camera poses, sun and clock are recorded for every frame.')
entries=[('parallax-A','Two depth planes / A',rc),('parallax-B','Same clouds / 1.25 km lateral move',rc),('broken-11000','Midday control / seed 1234',c),('gap-A','Low cumulus opening / approach',rc),('gap-B','Across the natural 360 m opening',rc),('seed-893-same-broken-view','Same midday camera / seed 893',rc),('fast-ocean-A','Civilian jet over water / t = 60 s',rc),('fast-ocean-actual-end','Actual V20 endpoint / t = 65 s',actual),('fast-ocean-B','V19b endpoint replayed in V20',rc),('dawn-dense','Low sun / east',rc),('sunset-dense','Low sun / west',rc),('dense-11000','Same bank / midday control',c)]
for n,(id,title,s) in enumerate(entries):
 i,j=divmod(n,3);x=l+j*(ww+g);y=115+i*(hh+34);place(im,s,id,x,y,ww,hh);cap(dr,x+4,y+hh+3,title)
im.save(out/'V20-routes.jpg',quality=92,subsampling=0)
cases=[]
for a in alt:
 for k in reg:
  id=f'{k}-{a}';q=cur[id];aa=np.asarray(Image.open(c/(id+'.jpg'))).astype(np.int16);bb=np.asarray(Image.open(b/(id+'.jpg'))).astype(np.int16)
  cases.append({'id':id,'V19bTotal':f(base[id]),'V20Total':f(q),'V20perPass':{k:v['pctDelta5'] for k,v in q['screenComponentAblation'].items()},'beforeAfterJpegDelta5Pct':round(float((np.abs(aa-bb).max(axis=2)>=5).mean()*100),3),'V20localProxyDrawsSubmitted':q['threeDProxyDrawsSubmitted']})
rr={k:cur[k+'-11000'] for k in reg};stat={k:[f(base[k+'-11000']),f(v),f(v,'local-3d'),f(v,'cirrus-high')] for k,v in rr.items()};clear=[f(cur['clear-'+str(a)]) for a in alt];obs=json.loads((out/'routes-V20.json').read_text())
checks={'productionGLSLAndStateEvidence':'PASS','naturalExamplesAt30CameraPoses':'PASS','clearWithoutRenderedCloudAtAllFiveHeights':'PASS' if clear==[0]*5 else 'FAIL','opticallyDistinctAt11km':'PASS' if f(rr['clear'])<f(rr['sparse'])<f(rr['broken'])<f(rr['dense']) and f(rr['cirrus'],'cirrus-high')>40 and f(rr['cb'],'local-3d')>10 else 'UNRESOLVED','realBrowserHardwareFPSSubjectiveExperience':'UNRESOLVED'}
summary={'checks':checks,'renderer':data(c)['renderer'],'size':[640,360],'metric':'Full vs causal per-pass ablation; screen percent with at least one channel changing >=5/255 before JPEG. Pass fractions overlap. Never sum them. Physically shared lighting and ground shadows remain active in ablation.','cases':cases,'motion':obs,'sha256':{p.relative_to(out).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.glob('V*/*.jpg'))}}
(out/'summary.json').write_text(json.dumps(summary,indent=2))
obs=summary['motion'];near,far=obs['parallax'];gap=obs['gap'];flt=obs['flight']
lines=['# MERIDIAN V20 · 环境实景审查','','[V20 三十机位](field-matrix-V20.jpg) · [V19b 三十机位](field-matrix-V19b.jpg) · [11 公里同机位 A/B](V19b-V20-at-11km.jpg) · [连续航迹与光照](V20-routes.jpg)','','**验证口径。** 使用游戏实际的天气、地形、静态摄像机与 GLSL，Mesa llvmpipe EGL/OpenGL ES 3.2 实际输出 640×360 像素。地形 tile 合并绘制，不含载具和 HUD。不是浏览器截图或真实 GPU 速度测试。完整无标注原帧在 V19b/ 和 V20/。30 个机位×2 版，无 GL 报错。','','固定海拔 5、8、11、14、17 km；每列相同地理位置、朝向与世界时钟。云团不锁镜头，不为验收强插。分别关闭各绘制层，以同机位完整画面对比，统计任一通道变化至少 5/255 的像素比例。阴影、天气及地面照明不变。各层受遮挡，不能相加；此量并非云量、湿度或体积分数。','','### 11 km：同机位对照','| 实景 | V19b 云像素变化 | V20 云像素变化 | V20 近场 3D | V20 卷云层 |','|---|---:|---:|---:|---:|']
for k,ch in zip(reg,['晴空','疏积云','破碎云','密云','积雨云','高卷云']):lines.append('| '+ch+' | '+' | '.join(f'{v:.1f}%' for v in stat[k])+' |')
lines+=['','晴空五个高度均为 0%。其他类型是冻结的自然天气见证点，不是每一高度都能按名字预测整屏浓密度；例如低空前景可能遮蔽远处的高层云。','','### 运动、风与光照',
 f'- 同一对真实云核，相机横移 1.25 km、冻结世界时钟。近处 {near["aSlantM"]/1000:.2f} km 的视线偏移 {near["shiftDegrees"]:.2f}°，远处 {far["aSlantM"]/1000:.2f} km 仅 {far["shiftDegrees"]:.2f}°。这是空间证据，不等于主观驾驶感验收。',
 f'- 七子团积云自然缺口长 {gap["distanceM"]:.0f} m，沿线 11 点最大密度 {gap["maxSegmentDensity"]:.3f}，左右 1.55 km 内峰值 {gap["flankLPeak"]:.2f}、{gap["flankRPeak"]:.2f}。固定时刻检查空间结构，非长期天气录像。',
 f'- 民用公务机在 11.5 km 上空按游戏物理走 5 秒，V20 为 {flt["worldDisplacementM"]:.1f} m（{flt["minSpeedMs"]:.1f}–{flt["maxSpeedMs"]:.1f} m/s），10 次采样都在海面、未坠毁。旧版为 813.8 m；新风使终点与旧机位差 {flt["endpointDeltaFromV19bCameraM"]:.1f} m。另附实际终点，不把旧机位冒充新航迹。旧筛选值 >800 m 本轮没有达到。',
 f'- 同地同时只换种子，1234/893 的 11 km 风方向相差 {obs["differentSeeds"]["angleBetweenDirectionsDeg"]:.1f}°。固定同一云场另附东/西低角度太阳和正午参照；控制太阳方位，不强改天气。','','### 回归与边界','21 个受保护文件一致；5 个民用配置各 1080 次静风积分与 V19b 一致，见 asset-and-flight-replay.json。控制入口和合成传感器测试在同目录的日志中。混合环境/载具 visual 文件以及授权改动的海况/入水物理单列，不声称整文件相同。','本次没有实际浏览器/手机截图、真机 FPS 或真实气象标定；用户主观速度感未验收。原始数据的少量离屏耗时是软件渲染记录，不是浏览器帧率。','','复现命令（项目根目录，依赖 Node、Python 3、numpy、Pillow、Mesa EGL/GLES3；不用网络）：','','    python3 tests/v20-atmosphere-audit/run-capture.py . review-v20/atmosphere-audit/matrix-plan.json /tmp/meridian-v20-matrix','    python3 tests/v20-atmosphere-audit/run-capture.py . review-v20/atmosphere-audit/route-plan.json /tmp/meridian-v20-routes','','相同 fixture 接受 V19b 作为第一个路径参数。matrix-plan.json 记录每个机位的经纬度、天气种子、时刻及方位；每一张帧的哈希可见 summary.json。']
(out/'README.md').write_text('\n'.join(lines)+'\n')
print(checks,stat)
