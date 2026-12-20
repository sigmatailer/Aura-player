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
  return /^(data:video)|\.(mp4|webm|mov)(\?|$)/i.test(src) ? (
    <video
      src={src}
      title={title}
      className={className}
      muted
      playsInline
      autoPlay
      loop
    />
  ) : (
    <img src={src} alt={alt} title={title} className={className} />
  );
}
