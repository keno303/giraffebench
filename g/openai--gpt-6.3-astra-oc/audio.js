'use strict';
// A quiet, local Web Audio soundscape. Nothing is started until unmuted.
function soundscape() {
  const audio=new AudioContext(), master=audio.createGain();
  master.gain.value=.42; master.connect(audio.destination);
  const rand=generator(47401), noise=audio.createBuffer(1,audio.sampleRate*6,audio.sampleRate);
  const samples=noise.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=2*rand()-1;
  function band(frequency,q,level,duration) {
    const filter=audio.createBiquadFilter(),src=audio.createBufferSource(),gain=audio.createGain();
    src.buffer=noise;src.loop=true;
    filter.type='bandpass';filter.frequency.value=frequency;filter.Q.value=q;gain.gain.value=level;
    src.connect(filter).connect(gain).connect(master);src.start(0,rand()*3);
    if(duration){
      gain.gain.setValueAtTime(level,audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+duration);
      src.stop(audio.currentTime+duration);
    }
    return gain.gain;
  }
  const wind=band(490,.63,.054), reeds=band(2500,1.6,.011);
  const insects=band(6180,14,.016);
  function whistle(at,pitch) {
    const osc=audio.createOscillator(),env=audio.createGain();
    osc.connect(env).connect(master);
    osc.frequency.setValueAtTime(pitch,at);
    osc.frequency.exponentialRampToValueAtTime(pitch*(1.25+rand()*.25),at+.049);
    osc.frequency.exponentialRampToValueAtTime(pitch*.87,at+.19);
    env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(.019,at+.03);
    env.gain.exponentialRampToValueAtTime(.0001,at+.205);osc.start(at);osc.stop(at+.22);
  }
  let nextCall=1;
  return {
    toggle(active) { if(active)audio.resume();else audio.suspend(); },
    update(t,oldTime){
      if(audio.state!=='running')return;
      const now=audio.currentTime;
      wind.value=.051+.017*Math.sin(now)+.012*Math.sin(now*1.9);
      reeds.value=.011+.005*Math.sin(now*1.73);
      insects.value=.012+.005*Math.sin(now*26)+.004*Math.cos(now*2.3);
      if(now>nextCall) {
        const hz=1710+rand()*1000;
        for(let i=0;i<2+rand()*3;i++)whistle(now+i*.22,hz*(.88+rand()*.23));
        nextCall=now+5+rand()*8;
      }
      for(const phase of [0,.145,.5,.645]) {
        if(Math.floor(t/period+.108-phase)>Math.floor(oldTime/period+.108-phase)) {
          band(94+rand()*36,.85,1.75,.28);
          band(780+rand()*300,.72,.24,.148);
          band(2650,1.25,.085,.32);
        }
      }
    }
  };
}
