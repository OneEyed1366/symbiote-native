import * as util from './util';
type IByte = number;
type IByteArray = IByte[];
type ITnfHeader = {
  mb: boolean;
  me: boolean;
  cf: boolean;
  sr: boolean;
  il: boolean;
  tnf: number;
};
type INdefRecord = {
  tnf: number;
  type: string | IByteArray;
  id: IByteArray;
  payload: IByteArray;
};
function createNdefRecord(tnf: number, type: string | IByteArray, id: string | IByteArray, payload: string | IByteArray): INdefRecord {
  const missingHeader = tnf === undefined || type === undefined;
  const missingBody = id === undefined || payload === undefined;
  if (missingHeader || missingBody) {
    throw new Error('missing required param');
  }
  if (type instanceof Array) {
    type = util.bytesToString(type) ?? '';
  }
  if (!(id instanceof Array)) {
    id = util.stringToBytes(id);
  }
  if (!(payload instanceof Array)) {
    payload = util.stringToBytes(payload);
  }
  const idBytes = id as IByteArray;
  const payloadBytes = payload as IByteArray;
  return {
    tnf,
    type,
    id: idBytes,
    payload: payloadBytes
  };
}
function encodeNdefMessage(ndefRecords: INdefRecord[]): IByteArray {
  const encodeTnf = ({
    mb,
    me,
    cf,
    sr,
    il,
    tnf
  }: ITnfHeader): number => {
    let value = tnf;
    if (mb) {
      value = value | 0x80;
    }
    if (me) {
      value = value | 0x40;
    }
    if (cf) {
      value = value | 0x20;
    }
    if (sr) {
      value = value | 0x10;
    }
    if (il) {
      value = value | 0x8;
    }
    return value;
  };
  let encoded: IByteArray = [];
  const cf = false;
  for (let i = 0; i < ndefRecords.length; i++) {
    const isMessageBegin = i === 0;
    const isMessageEnd = i === ndefRecords.length - 1;
    const isShortRecord = ndefRecords[i].payload.length < 0xff;
    const hasIdLength = ndefRecords[i].id.length > 0;
    const tnf_byte = encodeTnf({
      mb: isMessageBegin,
      me: isMessageEnd,
      cf,
      sr: isShortRecord,
      il: hasIdLength,
      tnf: ndefRecords[i].tnf,
    });
    encoded.push(tnf_byte);
    const rawType = ndefRecords[i].type;
    const record_type = Array.isArray(rawType)
      ? rawType
      : util.stringToBytes(rawType);
    encoded.push(record_type.length);
    const payload_length = ndefRecords[i].payload.length;
    if (isShortRecord) {
      encoded.push(payload_length);
    } else {
      encoded.push(payload_length >> 24);
      encoded.push(payload_length >> 16);
      encoded.push(payload_length >> 8);
      encoded.push(payload_length & 0xff);
    }
    if (hasIdLength) {
      const id_length = ndefRecords[i].id.length;
      encoded.push(id_length);
    }
    encoded = encoded.concat(record_type);
    if (hasIdLength) {
      encoded = encoded.concat(ndefRecords[i].id);
    }
    encoded = encoded.concat(ndefRecords[i].payload);
  }
  return encoded;
}
function decodeNdefMessage(ndefBytes: IByteArray | Uint8Array): INdefRecord[] {
  const decodeTnf = (tnf_byte: number): ITnfHeader => ({
    mb: (tnf_byte & 0x80) !== 0,
    me: (tnf_byte & 0x40) !== 0,
    cf: (tnf_byte & 0x20) !== 0,
    sr: (tnf_byte & 0x10) !== 0,
    il: (tnf_byte & 0x8) !== 0,
    tnf: tnf_byte & 0x7,
  });
  if (!Array.isArray(ndefBytes) && !(ndefBytes instanceof Uint8Array)) {
    throw new Error(
      'ndef.decodeMessage requires a Buffer, Uint8Array, or an Array of bytes',
    );
  }
  const bytes: IByteArray = Array.from(ndefBytes);
  const ndef_message: INdefRecord[] = [];
  while (bytes.length) {
    const tnf_byte = bytes.shift() as number;
    const header = decodeTnf(tnf_byte);
    const type_length = bytes.shift() as number;
    const payload_length = header.sr
      ? (bytes.shift() as number)
      : ((0xff & (bytes.shift() as number)) << 24) |
        ((0xff & (bytes.shift() as number)) << 16) |
        ((0xff & (bytes.shift() as number)) << 8) |
        (0xff & (bytes.shift() as number));
    const id_length = header.il ? (bytes.shift() as number) : 0;
    const record_type = bytes.splice(0, type_length);
    const id = bytes.splice(0, id_length);
    const payload = bytes.splice(0, payload_length);
    ndef_message.push(createNdefRecord(header.tnf, record_type, id, payload));
    if (header.me) {
      break;
    }
  }
  return ndef_message;
}
function equalToRecordType(
  record: INdefRecord,
  tnf: number,
  type: string,
): boolean {
  if (record.tnf !== tnf) {
    return false;
  }
  if (Array.isArray(record.type)) {
    return util.bytesToString(record.type) === type;
  }
  return record.type === type;
}
export { createNdefRecord, encodeNdefMessage, decodeNdefMessage, equalToRecordType };
