import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Studio UI boundary caught error:', error, info)
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--color-void)] text-[var(--color-snow)]">
          <div className="glass-card max-w-md w-full p-8 text-center space-y-4">
            <h2 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
              Something went wrong
            </h2>
            <p className="text-sm text-[var(--color-ghost)]">{this.state.message}</p>
            <button type="button" onClick={this.handleReload} className="btn-primary !py-2.5 !px-6 !text-sm">
              <span>Reset Studio</span>
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
