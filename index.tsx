import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);

/**
 * 顶层错误兜底。
 * 以前任何一个组件在提交阶段抛错（例如 "Failed to execute 'removeChild' on 'Node'"），
 * 整棵 React 树会被卸载 → Canvas 的 WebGL 上下文被销毁 → 整页纯黑、连 UI 都没了。
 * 这里包一层：出错时只显示一张卡片（附可复制的组件栈），页面不再变黑。
 */
const RootFallback: React.FC<{ message: string; stack: string }> = ({ message, stack }) => {
  const dump = `${message}\n\n${stack}`;
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: 24,
        background: '#05070c',
        color: '#cfe8ff',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        zIndex: 9999,
      }}
    >
      <div style={{ fontSize: 12, letterSpacing: 4, color: '#7ba7c9' }}>SCENE RECOVERED</div>
      <div style={{ fontSize: 20, fontWeight: 600 }}>现场已恢复</div>
      <div style={{ fontSize: 13, color: '#8fa8bd', maxWidth: 560, textAlign: 'center', lineHeight: 1.8 }}>
        已经自动恢复过两次都没成，说明这次是真异常。点「重新载入」即可；如果你刚改过代码、开发服务器一直在跑，按 Ctrl+F5 硬刷新最干净。
      </div>

      <div
        style={{
          marginTop: 4,
          maxWidth: 720,
          width: '100%',
          maxHeight: 200,
          overflow: 'auto',
          textAlign: 'left',
          fontSize: 10.5,
          lineHeight: 1.65,
          color: '#6d8ba3',
          fontFamily: 'ui-monospace, Consolas, monospace',
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 8,
          padding: '10px 12px',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      >
        {message}
        {'\n'}
        {stack}
      </div>

      <div style={{ display: 'flex', gap: 10 }}>
        <button
          onClick={() => {
            try {
              navigator.clipboard?.writeText(dump);
            } catch {
              /* noop */
            }
          }}
          style={{
            padding: '9px 20px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.18)',
            background: 'rgba(255,255,255,0.04)',
            color: '#9fb6c8',
            fontSize: 12,
            letterSpacing: 1,
            cursor: 'pointer',
          }}
        >
          复制错误信息
        </button>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '9px 26px',
            borderRadius: 999,
            border: '1px solid #24d0c8',
            background: 'rgba(36,208,200,0.12)',
            color: '#7ff5ec',
            fontSize: 12,
            letterSpacing: 2,
            cursor: 'pointer',
          }}
        >
          重新载入
        </button>
      </div>
    </div>
  );
};

class RootBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; stack: string; resetKey: number }
> {
  state = { error: null as Error | null, stack: '', resetKey: 0 };

  private retries = 0;
  private retryTimer: number | null = null;

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidMount() {
    // 连续成功跑满 8 秒就把重试额度还回去，避免长时间使用后偶发一次就没有自愈能力
    this.retryTimer = window.setTimeout(() => {
      this.retries = 0;
      try { sessionStorage.removeItem('rootAutoReloaded'); } catch { /* noop */ }
    }, 8000);
  }

  componentWillUnmount() {
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // componentStack 会指出到底是哪条组件链路炸的（形如 "\n    in Text\n    in mesh\n    in Canvas"）
    const stack = (info?.componentStack || '').trim();
    console.error('[RootBoundary]', error.message, '\n组件栈:', stack, '\n错误栈:', error.stack);
    (window as unknown as Record<string, unknown>).__reactFatal = {
      message: error.message,
      errorStack: error.stack,
      componentStack: stack,
    };
    this.setState({ stack });

    // 偶发的提交期异常（浏览器扩展改 DOM、自动翻译、摄像头驱动等）不该让用户停在兜底页：
    // 先自动重挂一次回到开场；还崩就整页重载一次（改完代码 HMR 把树改乱时只有整页刷新才干净）；
    // 第三次才认为是真问题，展示诊断卡片。
    if (this.retries < 1) {
      this.retries += 1;
      window.setTimeout(() => {
        this.setState((s) => ({ error: null, stack: '', resetKey: s.resetKey + 1 }));
      }, 900);
      return;
    }

    let reloaded = false;
    try { reloaded = sessionStorage.getItem('rootAutoReloaded') === '1'; } catch { /* noop */ }
    if (!reloaded) {
      try { sessionStorage.setItem('rootAutoReloaded', '1'); } catch { /* noop */ }
      window.setTimeout(() => window.location.reload(), 700);
    }
  }

  render() {
    if (this.state.error) {
      return <RootFallback message={this.state.error.message} stack={this.state.stack} />;
    }
    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
  }
}

root.render(
  // 刻意不套 React.StrictMode：它会整棵树挂载两次再卸载一次，
  // 而 three.js / MediaPipe / <video> 都会在挂载时创建原生 WebGL 上下文与 DOM 节点，
  // 双挂载期间极易触发 "removeChild is not a child of this node"，一击不可恢复。
  <RootBoundary>
    <App />
  </RootBoundary>
);
