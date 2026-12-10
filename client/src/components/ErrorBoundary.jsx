import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
    this.handleReload = this.handleReload.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error:', error, info);
  }

  handleReload() {
    window.location.reload();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="container py-5" style={{ maxWidth: '640px' }}>
          <div className="alert alert-danger shadow-sm">
            <h5 className="fw-bold">
              <i className="bi bi-exclamation-triangle me-2"></i>
              Something went wrong
            </h5>
            <p className="small mb-3">{this.state.error?.message || 'An unexpected error occurred.'}</p>
            <button type="button" className="btn btn-sm btn-danger" onClick={this.handleReload}>
              <i className="bi bi-arrow-clockwise me-1"></i>Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
