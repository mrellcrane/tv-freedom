package com.tvfreedom.testapp;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.security.spec.PKCS8EncodedKeySpec;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Pure-Java self-signed RSA-2048 X.509v3 certificate generator and file persistence
 * for Android TV Remote Protocol v2 mutual TLS (no BouncyCastle required).
 */
public final class SelfSignedCert {
    public final PrivateKey privateKey;
    public final X509Certificate certificate;

    public SelfSignedCert(PrivateKey privateKey, X509Certificate certificate) {
        this.privateKey = privateKey;
        this.certificate = certificate;
    }

    public static SelfSignedCert loadOrCreate(File dir, String commonName)
            throws IOException, GeneralSecurityException {
        File keyFile = new File(dir, "atvr_client.key.der");
        File certFile = new File(dir, "atvr_client.cert.der");
        if (keyFile.isFile() && certFile.isFile()) {
            byte[] keyBytes = readAll(keyFile);
            byte[] certBytes = readAll(certFile);
            PrivateKey priv = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(keyBytes));
            X509Certificate cert = (X509Certificate) CertificateFactory.getInstance("X.509")
                    .generateCertificate(new ByteArrayInputStream(certBytes));
            return new SelfSignedCert(priv, cert);
        }

        SelfSignedCert created = generate(commonName);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Failed to create cert directory: " + dir);
        }
        writeAll(keyFile, created.privateKey.getEncoded());
        writeAll(certFile, created.certificate.getEncoded());
        return created;
    }

    public static SelfSignedCert generate(String commonName) throws GeneralSecurityException, IOException {
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
        kpg.initialize(2048, new SecureRandom());
        KeyPair kp = kpg.generateKeyPair();

        // Build TBS (To-Be-Signed) X.509v3 certificate DER
        long now = System.currentTimeMillis();
        Date notBefore = new Date(now - 86_400_000L);
        Date notAfter = new Date(now + 10L * 365L * 86_400_000L);

        BigInteger serial = new BigInteger(63, new SecureRandom()).abs();
        if (serial.equals(BigInteger.ZERO)) serial = BigInteger.ONE;

        byte[] version = derExplicit(0, derInteger(BigInteger.valueOf(2))); // v3
        byte[] serialDer = derInteger(serial);
        byte[] sha256WithRsaAlgId = derSequence(
                derOid(new int[]{1, 2, 840, 113549, 1, 1, 11}), // sha256WithRSAEncryption
                derNull()
        );
        byte[] name = derSequence(
                derSet(derSequence(
                        derOid(new int[]{2, 5, 4, 3}), // CN
                        derUtf8String(commonName)
                ))
        );
        byte[] validity = derSequence(derTime(notBefore), derTime(notAfter));
        byte[] spki = kp.getPublic().getEncoded();

        byte[] tbs = derSequence(version, serialDer, sha256WithRsaAlgId, name, validity, name, spki);

        Signature sig = Signature.getInstance("SHA256withRSA");
        sig.initSign(kp.getPrivate());
        sig.update(tbs);
        byte[] sigBytes = sig.sign();

        byte[] certDer = derSequence(tbs, sha256WithRsaAlgId, derBitString(sigBytes));
        X509Certificate cert = (X509Certificate) CertificateFactory.getInstance("X.509")
                .generateCertificate(new ByteArrayInputStream(certDer));
        cert.verify(kp.getPublic());
        return new SelfSignedCert(kp.getPrivate(), cert);
    }

    public KeyStore toKeyStore(char[] password) throws GeneralSecurityException, IOException {
        KeyStore ks = KeyStore.getInstance(KeyStore.getDefaultType());
        ks.load(null, password);
        ks.setKeyEntry("client", privateKey, password, new Certificate[]{certificate});
        return ks;
    }

    // --- Minimal ASN.1 DER helpers ---

    private static byte[] derTag(int tag, byte[] content) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(tag);
        int len = content.length;
        if (len < 128) {
            out.write(len);
        } else if (len < 256) {
            out.write(0x81);
            out.write(len);
        } else if (len < 65536) {
            out.write(0x82);
            out.write((len >> 8) & 0xFF);
            out.write(len & 0xFF);
        } else {
            out.write(0x83);
            out.write((len >> 16) & 0xFF);
            out.write((len >> 8) & 0xFF);
            out.write(len & 0xFF);
        }
        out.write(content, 0, content.length);
        return out.toByteArray();
    }

    private static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] p : parts) out.write(p, 0, p.length);
        return out.toByteArray();
    }

    private static byte[] derSequence(byte[]... parts) {
        return derTag(0x30, concat(parts));
    }

    private static byte[] derSet(byte[]... parts) {
        return derTag(0x31, concat(parts));
    }

    private static byte[] derExplicit(int tagNum, byte[] inner) {
        return derTag(0xA0 | tagNum, inner);
    }

    private static byte[] derInteger(BigInteger val) {
        return derTag(0x02, val.toByteArray());
    }

    private static byte[] derNull() {
        return new byte[]{0x05, 0x00};
    }

    private static byte[] derBitString(byte[] bytes) {
        byte[] content = new byte[bytes.length + 1];
        content[0] = 0x00; // unused bits
        System.arraycopy(bytes, 0, content, 1, bytes.length);
        return derTag(0x03, content);
    }

    private static byte[] derUtf8String(String s) {
        return derTag(0x0C, s.getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] derOid(int[] oid) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(oid[0] * 40 + oid[1]);
        for (int i = 2; i < oid.length; i++) {
            int v = oid[i];
            byte[] tmp = new byte[5];
            int idx = 4;
            tmp[idx--] = (byte) (v & 0x7F);
            v >>>= 7;
            while (v > 0) {
                tmp[idx--] = (byte) ((v & 0x7F) | 0x80);
                v >>>= 7;
            }
            out.write(tmp, idx + 1, 4 - idx);
        }
        return derTag(0x06, out.toByteArray());
    }

    private static byte[] derTime(Date date) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyyMMddHHmmss'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        String s = fmt.format(date);
        // Use GeneralizedTime (0x18) for dates >= 2050, UTCTime (0x17) otherwise
        int year = Integer.parseInt(s.substring(0, 4));
        if (year >= 2050) {
            return derTag(0x18, s.getBytes(StandardCharsets.US_ASCII));
        }
        return derTag(0x17, s.substring(2).getBytes(StandardCharsets.US_ASCII));
    }

    private static byte[] readAll(File f) throws IOException {
        try (FileInputStream in = new FileInputStream(f);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) >= 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private static void writeAll(File f, byte[] data) throws IOException {
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(data);
        }
    }
}
