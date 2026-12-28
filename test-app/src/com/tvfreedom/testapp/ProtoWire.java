package com.tvfreedom.testapp;

import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Minimal protobuf wire-format encoder/decoder for Android TV Remote Protocol v2
 * (polo.proto + remotemessage.proto) without external dependencies.
 */
public final class ProtoWire {
    public static final int WIRE_VARINT = 0;
    public static final int WIRE_64BIT = 1;
    public static final int WIRE_LEN = 2;
    public static final int WIRE_32BIT = 5;

    private ProtoWire() {}

    public static final class Field {
        public final int number;
        public final int wireType;
        public final long varint;
        public final byte[] bytes;

        Field(int number, int wireType, long varint, byte[] bytes) {
            this.number = number;
            this.wireType = wireType;
            this.varint = varint;
            this.bytes = bytes;
        }
    }

    public static final class Writer {
        private final ByteArrayOutputStream out = new ByteArrayOutputStream();

        public Writer varint(int fieldNumber, long value) {
            writeVarint(out, ((long) fieldNumber << 3) | WIRE_VARINT);
            writeVarint(out, value);
            return this;
        }

        public Writer bytes(int fieldNumber, byte[] data) {
            writeVarint(out, ((long) fieldNumber << 3) | WIRE_LEN);
            writeVarint(out, data.length);
            out.write(data, 0, data.length);
            return this;
        }

        public Writer string(int fieldNumber, String value) {
            return bytes(fieldNumber, value.getBytes(StandardCharsets.UTF_8));
        }

        public Writer message(int fieldNumber, Writer nested) {
            return bytes(fieldNumber, nested.toByteArray());
        }

        public byte[] toByteArray() {
            return out.toByteArray();
        }
    }

    public static void writeVarint(OutputStream out, long value) {
        long v = value;
        try {
            while ((v & ~0x7FL) != 0L) {
                out.write((int) ((v & 0x7FL) | 0x80L));
                v >>>= 7;
            }
            out.write((int) v);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }

    public static void writeDelimited(OutputStream out, byte[] payload) throws IOException {
        ByteArrayOutputStream frame = new ByteArrayOutputStream(payload.length + 5);
        writeVarint(frame, payload.length);
        frame.write(payload);
        out.write(frame.toByteArray());
        out.flush();
    }

    public static byte[] readDelimited(InputStream in) throws IOException {
        long len = readVarint(in);
        if (len < 0 || len > 1024 * 1024) {
            throw new IOException("Invalid protobuf frame length: " + len);
        }
        byte[] buf = new byte[(int) len];
        int off = 0;
        while (off < buf.length) {
            int n = in.read(buf, off, buf.length - off);
            if (n < 0) {
                throw new EOFException("EOF inside protobuf frame");
            }
            off += n;
        }
        return buf;
    }

    public static long readVarint(InputStream in) throws IOException {
        long result = 0;
        int shift = 0;
        while (shift < 64) {
            int b = in.read();
            if (b < 0) {
                throw new EOFException("EOF reading varint");
            }
            result |= (long) (b & 0x7F) << shift;
            if ((b & 0x80) == 0) {
                return result;
            }
            shift += 7;
        }
        throw new IOException("Malformed varint (too long)");
    }

    public static List<Field> parse(byte[] data) throws IOException {
        List<Field> fields = new ArrayList<>();
        int pos = 0;
        while (pos < data.length) {
            long[] tagRes = readVarintAt(data, pos);
            long tag = tagRes[0];
            pos = (int) tagRes[1];
            int fieldNumber = (int) (tag >>> 3);
            int wireType = (int) (tag & 0x07);
            if (wireType == WIRE_VARINT) {
                long[] valRes = readVarintAt(data, pos);
                pos = (int) valRes[1];
                fields.add(new Field(fieldNumber, wireType, valRes[0], null));
            } else if (wireType == WIRE_64BIT) {
                if (pos + 8 > data.length) throw new IOException("Truncated 64-bit field");
                byte[] b = new byte[8];
                System.arraycopy(data, pos, b, 0, 8);
                pos += 8;
                fields.add(new Field(fieldNumber, wireType, 0, b));
            } else if (wireType == WIRE_LEN) {
                long[] lenRes = readVarintAt(data, pos);
                int len = (int) lenRes[0];
                pos = (int) lenRes[1];
                if (len < 0 || pos + len > data.length) {
                    throw new IOException("Truncated length-delimited field");
                }
                byte[] b = new byte[len];
                System.arraycopy(data, pos, b, 0, len);
                pos += len;
                fields.add(new Field(fieldNumber, wireType, 0, b));
            } else if (wireType == WIRE_32BIT) {
                if (pos + 4 > data.length) throw new IOException("Truncated 32-bit field");
                byte[] b = new byte[4];
                System.arraycopy(data, pos, b, 0, 4);
                pos += 4;
                fields.add(new Field(fieldNumber, wireType, 0, b));
            } else {
                throw new IOException("Unsupported wire type: " + wireType);
            }
        }
        return fields;
    }

    public static Field findFirst(List<Field> fields, int number) {
        for (Field f : fields) {
            if (f.number == number) return f;
        }
        return null;
    }

    private static long[] readVarintAt(byte[] data, int pos) throws IOException {
        long result = 0;
        int shift = 0;
        while (pos < data.length && shift < 64) {
            int b = data[pos++] & 0xFF;
            result |= (long) (b & 0x7F) << shift;
            if ((b & 0x80) == 0) {
                return new long[]{result, pos};
            }
            shift += 7;
        }
        throw new IOException("Truncated or malformed varint");
    }
}
