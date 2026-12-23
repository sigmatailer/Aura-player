import { profileUrl } from "../utils/profileUrl";
function playInline(node:HTMLVideoElement|null){
  if(node){node.muted=true;void node.play().catch(()=>{});}
}
export function ProfileMedia({
  src,
  alt = "",
  className,
  title,
  onError,
}: {
  src: string;
  alt?: string;
  className?: string;
  title?: string;
  onError?: () => void;
}) {
  src = profileUrl(src);
  return /^(data:video)|\.(mp4|webm|mov)(\?|$)/i.test(src) ? (
    <video
      onError={onError}
      src={src}
      title={title}
      className={className}
      ref={playInline}
      muted
      playsInline
      autoPlay
      loop
    />
  ) : (
    <img referrerPolicy="no-referrer" decoding="async" onError={onError} src={src} alt={alt} title={title} className={className} />
  );
}
