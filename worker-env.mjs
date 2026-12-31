// Only the listing worker needs the data directory and private search center.
// Chromium inherits no app settings, including any left over from older releases.
export function workerEnv(source,settings=[]){
  const env={...source}
  for(const name of Object.keys(env)){
    if(/^(CAR_FINDER_|GITHUB_CLIENT_|MARKETCHECK_|DISCORD_)/.test(name)&&!settings.includes(name))delete env[name]
  }
  return env
}
