import {readFileSync} from 'node:fs';

const effect = readFileSync(new URL('./team-level-dance.js', import.meta.url), 'utf8');

// The stream renderer is supplied by the creator Site. Extend its existing dance
// and its two canvas passes so the LIVE source and its captured frames match.
export function withTeamLevelDance(source) {
  if (source.includes('function phoenixTeamLevelDance(')) return source;
  const start = /this\.choreography\s*=\s*null\s*;\s*this\.sceneImage\s*=\s*null\s*;/;
  const behind = /if\s*\(\s*this\.development\s*\)\s*this\.ctx\.translate\(\s*stepX\s*,\s*stepY\s*\)\s*;/;
  const front = /this\.ctx\.restore\(\)\s*;\s*this\.lastFrame\s*=\s*id\b/;
  if (![start, behind, front].every(pattern => pattern.test(source))) {
    throw new Error('The upstream Phoenix motion interface changed.');
  }
  const draw = foreground => 'drawPhoenixTeamPaper(this.ctx,this.choreography,left+stepX,top+stepY,scale,' + foreground + ');';
  return source
    .replace(start, match => match + "if(name==='levelUp')this.choreography=phoenixTeamLevelDance(this.key);")
    .replace(behind, match => draw(false) + match)
    .replace(front, match => draw(true) + match) + '\n' + effect;
}
