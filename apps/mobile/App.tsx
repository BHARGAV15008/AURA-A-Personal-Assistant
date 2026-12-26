import React, { useState } from 'react';
import { SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE = process.env.EXPO_PUBLIC_AURA_API || 'http://10.0.2.2:3000';

export default function App() {
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState('AURA Mobile ready. Push to talk or type a command.');
  const [busy, setBusy] = useState(false);

  const sendTurn = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: prompt, sessionId: 'mobile' }),
      });
      const sseText = await res.text();
      const tokens = sseText
        .split('\n\n')
        .filter((f) => f.startsWith('event: token'))
        .map((f) => {
          const dataLine = f.split('\n').find((l) => l.startsWith('data: '));
          return dataLine ? (JSON.parse(dataLine.slice(6)).delta as string) : '';
        })
        .join('');
      setReply(tokens || 'Completed.');
      setPrompt('');
    } catch {
      setReply('Unable to reach AURA gateway.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title}>AURA Mobile</Text>
        <Text style={styles.body}>{reply}</Text>
      </View>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={prompt}
          onChangeText={setPrompt}
          placeholder="Ask AURA..."
          placeholderTextColor="#64748b"
        />
        <TouchableOpacity style={styles.btn} onPress={() => void sendTurn()}>
          <Text style={styles.btnText}>{busy ? '...' : 'Send'}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07090f', padding: 16, justifyContent: 'space-between' },
  card: { backgroundColor: '#0f172a', borderRadius: 16, padding: 16 },
  title: { color: '#818cf8', fontWeight: '700', fontSize: 16, marginBottom: 8 },
  body: { color: '#e2e8f0', fontSize: 14 },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, backgroundColor: '#0f172a', color: '#fff', borderRadius: 12, paddingHorizontal: 12 },
  btn: { backgroundColor: '#4f46e5', borderRadius: 12, paddingHorizontal: 18, justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
});
