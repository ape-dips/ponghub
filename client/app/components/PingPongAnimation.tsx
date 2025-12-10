export default function PingPongAnimation() {
  return (
    <div className="pingpong-animation">
      <div className="pingpong-stage" aria-hidden="true">
        <div className="pingpong-rally">
          <div className="pingpong-paddle pingpong-paddle-left">
            <div className="pingpong-face pingpong-face-front" />
            <div className="pingpong-face pingpong-face-back" />
            <div className="pingpong-handle" />
          </div>
          <div className="pingpong-hit pingpong-hit-left" />
          <div className="pingpong-ball" />
          <div className="pingpong-paddle pingpong-paddle-right">
            <div className="pingpong-face pingpong-face-front" />
            <div className="pingpong-face pingpong-face-back" />
            <div className="pingpong-handle" />
          </div>
          <div className="pingpong-hit pingpong-hit-right" />
        </div>
      </div>
      <span className="sr-only">Looping animation of two paddles rallying a table tennis ball</span>
    </div>
  );
}
