import React, { Component, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { lightTheme } from '../theme/theme';

interface Props {
  /** Shown in the fallback ("Breed list", "Breed details"...). */
  feature: string;
  children: ReactNode;
  onError?: (error: Error) => void;
}
interface State {
  error: Error | null;
}

/**
 * Wraps each major feature so a render crash in one area leaves the rest of the app
 * (navigation, other screens, cached data) alive. Class component: required by React.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error): void {
    this.props.onError?.(error);
  }

  private reset = () => this.setState({ error: null });

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    // Theme hooks are unsafe inside a crashed tree; use static neutral colours.
    const t = lightTheme;
    return (
      <View style={[styles.wrap, { backgroundColor: t.bg }]} accessibilityRole="alert">
        <Text style={[styles.title, { color: t.text }]}>
          {this.props.feature} hit a problem
        </Text>
        <Text style={[styles.body, { color: t.textMuted }]}>
          {this.state.error.message}
        </Text>
        <Pressable
          onPress={this.reset}
          accessibilityRole="button"
          style={[styles.btn, { backgroundColor: t.primary }]}>
          <Text style={{ color: t.onPrimary, fontWeight: '600' }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  body: { fontSize: 14, textAlign: 'center', marginBottom: 16 },
  btn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
});
