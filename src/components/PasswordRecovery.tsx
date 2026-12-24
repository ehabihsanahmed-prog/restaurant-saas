import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../lib/supabase';

export function PasswordRecovery() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isChanging, setIsChanging] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { if (data.session?.user) setIsChanging(true); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session?.user) setIsChanging(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const sendLink = async () => {
    if (!supabase) { setMessage('Password recovery is not connected in this offline demo.'); return; }
    if (!email.trim()) { setMessage('Enter the email on your account.'); return; }
    setBusy(true);
    const redirectTo = typeof window === 'undefined' ? undefined : `${window.location.origin}${window.location.pathname}?mode=reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    setMessage(error ? 'Could not send the reset link. Check the email and Supabase email settings.' : 'If that account exists, a password reset link has been sent to its email.');
    setBusy(false);
  };

  const savePassword = async () => {
    if (!supabase) return;
    if (password.length < 8) { setMessage('Choose a password with at least 8 characters.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setMessage(error ? 'The verified reset session expired. Request a new email link.' : 'Password updated. You can sign in with the new password.');
    setBusy(false);
  };

  return <View style={styles.screen}><Text style={styles.kicker}>ACCOUNT SECURITY</Text><Text style={styles.title}>{isChanging ? 'Choose a new password' : 'Reset your password'}</Text><Text style={styles.copy}>{isChanging ? 'Your email link verified this account. Enter a new password to finish.' : 'We will email a verification link to the address on your account.'}</Text>{!isChanging ? <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="Account email" placeholderTextColor="#8A918D" style={styles.input} value={email} /> : <TextInput autoComplete="new-password" onChangeText={setPassword} placeholder="New password (8+ characters)" placeholderTextColor="#8A918D" secureTextEntry style={styles.input} value={password} />}<Pressable disabled={busy} onPress={() => void (isChanging ? savePassword() : sendLink())} style={styles.button}><Text style={styles.buttonText}>{busy ? 'Please wait…' : isChanging ? 'Save new password' : 'Email me a reset link'}</Text></Pressable>{message ? <Text style={styles.message}>{message}</Text> : null}<Text style={styles.note}>Email verification is available when Supabase Auth is configured. Phone verification needs an SMS provider and is not enabled yet.</Text></View>;
}

const styles = StyleSheet.create({ screen: { backgroundColor: '#FFF9F3', flex: 1, justifyContent: 'center', padding: 26 }, kicker: { color: '#A16B3A', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }, title: { color: '#183C35', fontSize: 29, fontWeight: '800', marginTop: 7 }, copy: { color: '#706861', fontSize: 15, lineHeight: 22, marginTop: 8 }, input: { backgroundColor: '#FFFFFF', borderColor: '#E7DDD2', borderRadius: 12, borderWidth: 1, color: '#1D2723', fontSize: 15, marginTop: 20, paddingHorizontal: 13, paddingVertical: 13 }, button: { alignItems: 'center', backgroundColor: '#183C35', borderRadius: 12, marginTop: 12, paddingVertical: 14 }, buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' }, message: { color: '#276051', fontSize: 14, lineHeight: 20, marginTop: 16, textAlign: 'center' }, note: { color: '#8A7566', fontSize: 12, lineHeight: 18, marginTop: 20, textAlign: 'center' } });
