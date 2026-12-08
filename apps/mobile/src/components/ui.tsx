import { Dealer } from './Dealer';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { C } from '../theme';

export function Button({ title, onPress, kind = 'primary', disabled, style, small }: {
  title: string; onPress?: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; disabled?: boolean; style?: ViewStyle; small?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [s.btn, small && s.small, s[kind], disabled && { opacity: 0.4 }, pressed && { opacity: 0.75 }, style]}
    >
      <Text style={[s.btnText, kind === 'secondary' && { color: C.bg }, small && { fontSize: 14 }]}>{title}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{props.label}</Text>
      <TextInput placeholderTextColor={C.mute} {...props} style={[s.input, props.style]} />
    </View>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <View style={s.seg}>
        {options.map((o) => (
          <Pressable key={String(o.value)} onPress={() => onChange(o.value)} style={[s.segItem, o.value === value && s.segOn]}>
            <Text style={[s.segText, o.value === value && { color: C.bg }]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export const Screen = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => (
  <View style={[{ flex: 1, backgroundColor: C.bg }, style]}>{children}</View>
);
export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text style={s.h2}>{children}</Text>;
export const P = ({ children, mute }: { children: ReactNode; mute?: boolean }) => <Text style={[s.p, mute && { color: C.mute }]}>{children}</Text>;
/** Loading: the House Dealer shuffles while we wait. */
export const Loading = () => (
  <Screen style={{ alignItems: 'center', justifyContent: 'center' }}>
    <Dealer pose="shuffle" height={150} />
    <View style={{ width: 220, height: 6, borderRadius: 3, backgroundColor: '#5a3a1c', marginBottom: 18 }} />
    <ActivityIndicator color={C.gold} />
  </Screen>
);
export const ErrorText = ({ children }: { children: ReactNode }) => (children ? <Text style={s.err}>{children}</Text> : null);

export const s = StyleSheet.create({
  btn: { paddingVertical: 15, paddingHorizontal: 20, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginVertical: 6 },
  small: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 10, marginVertical: 3 },
  primary: { backgroundColor: C.red },
  secondary: { backgroundColor: C.ink },
  ghost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.line },
  danger: { backgroundColor: '#7a1c17' },
  btnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  label: { color: C.mute, fontSize: 13, marginBottom: 6, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  input: { backgroundColor: C.panel, color: C.ink, borderRadius: 12, padding: 14, fontSize: 17, borderWidth: 1, borderColor: C.line },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segItem: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line },
  segOn: { backgroundColor: C.gold, borderColor: C.gold },
  segText: { color: C.ink, fontWeight: '600', fontSize: 14 },
  h1: { color: C.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.5, marginBottom: 8 },
  h2: { color: C.ink, fontSize: 20, fontWeight: '800', marginTop: 18, marginBottom: 8 },
  p: { color: C.ink, fontSize: 16, lineHeight: 22, marginBottom: 8 },
  err: { color: '#ffb4ae', fontSize: 15, marginVertical: 8 },
});
