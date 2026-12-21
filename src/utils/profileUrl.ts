export function profileUrl(value:string) {
  return value.trim().replace(/^(?:https?:\/\/31\.77\.15\.175(?::8090)?)?(?=\/api\/files\/)/i, "https://31.77.15.175");
}
