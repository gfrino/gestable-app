import math, struct, wave
SR=44100
dur=4.0
N=int(SR*dur)
buf=[0.0]*N
def note(freq,t0,amp=0.32,decay=1.6,length=2.2):
    s=int(t0*SR)
    for i in range(int(length*SR)):
        if s+i>=N: break
        t=i/SR
        env=(1-math.exp(-t*90))*math.exp(-t*decay)
        # soft marimba/kalimba-like: fundamental + gentle 4x partial (marimba) + octave
        v=(math.sin(2*math.pi*freq*t)
           +0.25*math.sin(2*math.pi*freq*2*t)*math.exp(-t*3)
           +0.12*math.sin(2*math.pi*freq*3.98*t)*math.exp(-t*8))
        buf[s+i]+=amp*env*v
f=lambda n: 440*2**((n-69)/12)
# G major pentatonic, gentle rising then resolving phrase
seq=[(67,0.00),(71,0.28),(74,0.56),(79,0.84),(76,1.40),(74,1.68),(79,1.96)]
for n,t in seq: note(f(n),t)
note(f(55),0.0,amp=0.18,decay=1.0,length=3.0)  # soft bass G3
note(f(62),1.40,amp=0.14,decay=1.0,length=2.5) # D4
peak=max(abs(x) for x in buf)
g=0.7/peak
# fade last 0.15 s to avoid click at loop
for i in range(N):
    fade=min(1.0,(N-i)/(0.15*SR))
    buf[i]*=g*fade
w=wave.open('squillo.wav','w'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
w.writeframes(b''.join(struct.pack('<h',int(max(-1,min(1,x))*32767)) for x in buf)); w.close()
