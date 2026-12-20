import { AudioLines, ArrowRight, UserPlus } from "lucide-react";
import { go } from "./core";
export function Welcome({ guest }: { guest: () => void }) {
  return (
    <section className="welcome">
      <svg viewBox="0 0 393 290" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <g
            key={i}
            fill="none"
            stroke="currentColor"
            strokeWidth={i % 4 === 0 ? 1.7 : 0.8}
            opacity={0.45 + (i % 5) * 0.13}
          >
            <path
              d={`M-28 ${151 + i * 9} C 50 ${148 + i * 12} ${165 + i * 7} ${42 + i * 9} ${199 + i * 9} -24`}
            />
            <path
              d={`M${357 + i * 12} -20 Q ${217 + i * 14} ${190 - i * 6} 427 ${280 + i * 5}`}
            />
          </g>
        ))}
      </svg>
      <div>
        <div className="brand">
          <AudioLines /> AURA
        </div>
        <h1>
          Твой путь в мир
          <br />
          <b>бесконечного звука</b>
        </h1>
        <button onClick={() => go("Аккаунт")}>
          <ArrowRight />
          Войти
        </button>
        <button onClick={() => go("Регистрация")}>
          <UserPlus />
          Зарегистрироваться
        </button>
        <button className="guest" onClick={guest}>
          Продолжить без аккаунта
        </button>
      </div>
    </section>
  );
}
