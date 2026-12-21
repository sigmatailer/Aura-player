import { profileUrl } from "../utils/profileUrl";
function playInline(node:HTMLVideoElement|null){
  if(node){node.muted=true;void node.play().catch(()=>{});}
}
export function ProfileMedia({
  src,
  alt = "",
  className,
  title,
}: {
  src: string;
  alt?: string;
  className?: string;
  title?: string;
}) {
  src = profileUrl(src);
  return /^(data:video)|\.(mp4|webm|mov)(\?|$)/i.test(src) ? (
    <video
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
    <img src={src} alt={alt} title={title} className={className} />
  );
}
