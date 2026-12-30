export type AddrSelectMode =
  | 'USER_I'
  | 'USER_D'
  | 'SUP_I'
  | 'SUP_D'
  | 'KER_I'
  | 'KER_D'
  | 'PROG_PHY'
  | 'CONS_PHY';

export type DataSelectMode = 'DATA_PATHS' | 'BUS_REG' | 'MU_ADRS' | 'DISPLAY_REG';

export type KeylockPos = 'OFF' | 'POWER' | 'LOCK';

export type ControlSwitchId =
  | 'LOAD_ADRS'
  | 'EXAM'
  | 'DEP'
  | 'CONT'
  | 'ENABLE_HALT'
  | 'S_INST'
  | 'START';

export const ADDR_SELECT_ORDER: AddrSelectMode[] = [
  'USER_I',
  'USER_D',
  'SUP_I',
  'SUP_D',
  'KER_I',
  'KER_D',
  'PROG_PHY',
  'CONS_PHY',
];

export const ADDR_SELECT_LABELS: Record<AddrSelectMode, string> = {
  USER_I: 'USER I',
  USER_D: 'USER D',
  SUP_I: 'SUP I',
  SUP_D: 'SUP D',
  KER_I: 'KER I',
  KER_D: 'KER D',
  PROG_PHY: 'PROG PHY',
  CONS_PHY: 'CONS PHY',
};

export const DATA_SELECT_ORDER: DataSelectMode[] = [
  'DATA_PATHS',
  'BUS_REG',
  'MU_ADRS',
  'DISPLAY_REG',
];

export const DATA_SELECT_LABELS: Record<DataSelectMode, string> = {
  DATA_PATHS: 'DATA PATHS',
  BUS_REG: 'BUS REG',
  MU_ADRS: 'MU ADRS',
  DISPLAY_REG: 'DISPLAY REG',
};

export interface PDP11ProgramMeta {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  startAddr: number;
  defaultSr: number;
}

export const PDP11_PROGRAMS: PDP11ProgramMeta[] = [
  {
    id: 'unix-idle',
    label: 'UNIX v6 Idle Loop',
    shortLabel: 'UNIX v6',
    description: 'Классическая петля ожидания Thompson/Ritchie со сдвигом в регистре 177570',
    startAddr: 0o001000,
    defaultSr: 0o000001,
  },
  {
    id: 'chase',
    label: 'Бегущий огонь (Chase)',
    shortLabel: 'Chase',
    description: 'Циклический сдвиг паттерна; переключатели SR задают маску и направление',
    startAddr: 0o001000,
    defaultSr: 0o000007,
  },
  {
    id: 'counter',
    label: 'Счётчик Switch Register',
    shortLabel: 'Счётчик',
    description: 'Читает SR[15:0] как шаг приращения и отображает сумму в DATA LED',
    startAddr: 0o001000,
    defaultSr: 0o000003,
  },
  {
    id: 'memwalk',
    label: 'Тест памяти (Memory Walk)',
    shortLabel: 'MemWalk',
    description: 'Запись и проверка бегущей единицы по адресам 002000–002076',
    startAddr: 0o001000,
    defaultSr: 0o000001,
  },
  {
    id: 'night-shift',
    label: 'Night Shift Anomaly (03:14)',
    shortLabel: 'Night Shift',
    description: 'Таинственный ночной перехват шины: циклические сигнатуры HELP / 0314',
    startAddr: 0o001000,
    defaultSr: 0o000314,
  },
];

// 4KW (8 KB) word-addressable RAM (byte addresses 000000..017776)
export const PDP11_MEM_WORDS = 4096;
export const DISPLAY_REG_ADDR = 0o177570;

export interface PDP11StatusLeds {
  parErr: boolean;
  adrsErr: boolean;
  run: boolean;
  pause: boolean;
  master: boolean;
  user: boolean;
  sup: boolean;
  kernel: boolean;
  dataMode: boolean;
  addr16: boolean;
  addr18: boolean;
  addr22: boolean;
  parHigh: boolean;
  parLow: boolean;
  dcLo: boolean;
  instSpace: boolean;
  dataSpace: boolean;
}

export interface PDP11State {
  keylock: KeylockPos;
  /** 22-bit Switch Register (bits 0..21) */
  switchRegister: number;
  /** Latching ENABLE/HALT switch: true = ENABLE, false = HALT */
  enableSwitch: boolean;
  /** White LAMP TEST paddle: when true (and powered), illuminates every panel lamp */
  lampTest: boolean;
  /** Rotary knobs */
  addrSelect: AddrSelectMode;
  dataSelect: DataSelectMode;
  /** 22-bit physical/console address register (even word aligned) */
  addressRegister: number;
  /** 16-bit bus/console data register */
  dataRegister: number;
  /** 16-bit dedicated light display register at 177570 */
  displayRegister: number;
  /** Program counter (16-bit word address) */
  pc: number;
  /** General registers R0..R7 (R7 mirrors pc) */
  regs: number[];
  /** Processor Status Word flags */
  pswN: boolean;
  pswZ: boolean;
  pswV: boolean;
  pswC: boolean;
  /** CPU run/halt state */
  running: boolean;
  /** Error & transient flags */
  adrsErr: boolean;
  parErr: boolean;
  examStepArmed: boolean;
  depStepArmed: boolean;
  /** Selected active demo program */
  programId: string;
  /** Internal clock phase for smooth blinkenlights animations */
  cycleCount: number;
  /** Memory array (word-indexed) */
  memory: Uint16Array;
  /** Last status message in Russian */
  note: string;
  /** Anomaly sequence index (for Night Shift Watch easter egg) */
  anomalyStep: number;
  /** Computed micro-address readout */
  muAdrs: number;
}

export function formatOctal(val: number, digits: number): string {
  const mask = digits >= 8 ? 0x3fffff : (1 << (digits * 3)) - 1;
  return ((val >>> 0) & mask).toString(8).padStart(digits, '0');
}

function writeWords(mem: Uint16Array, startByteAddr: number, words: number[]) {
  let idx = (startByteAddr >>> 1) & (PDP11_MEM_WORDS - 1);
  for (const w of words) {
    mem[idx % PDP11_MEM_WORDS] = w & 0xffff;
    idx += 1;
  }
}

export function loadProgramIntoMemory(mem: Uint16Array, programId: string): number {
  mem.fill(0);

  if (programId === 'unix-idle') {
    // Classic rotary / shift idle display mimicking UNIX v6 idle() loop
    // 001000: MOV #000003, R0
    // 001004: MOV R0, @#177570
    // 001010: ROL R0
    // 001012: INC R1
    // 001014: BR 001004
    writeWords(mem, 0o001000, [
      0o012700, 0o000003,
      0o010037, 0o177570,
      0o006100,
      0o005201,
      0o000773,
    ]);
    return 0o001000;
  }

  if (programId === 'chase') {
    // Uses Switch Register at 177570 for pattern speed & direction
    writeWords(mem, 0o001000, [
      0o012700, 0o000007,
      0o010037, 0o177570,
      0o006100,
      0o000774,
    ]);
    return 0o001000;
  }

  if (programId === 'counter') {
    // Adds Switch Register low bits to R0
    writeWords(mem, 0o001000, [
      0o005000,
      0o063700, 0o177570,
      0o010037, 0o177570,
      0o000772,
    ]);
    return 0o001000;
  }

  if (programId === 'memwalk') {
    // Walks bit through memory block 002000..002076
    writeWords(mem, 0o001000, [
      0o012701, 0o002000,
      0o012700, 0o000001,
      0o010021,
      0o006100,
      0o022701, 0o002100,
      0o001373,
      0o000766,
    ]);
    return 0o001000;
  }

  // Night Shift Anomaly (subtle Easter egg inspired by Reddit Night Shift Watch)
  // Stores octal signature words in 002000 ("HELP", "0314", "WAIT", "TTY0")
  writeWords(mem, 0o001000, [
    0o012700, 0o001016,
    0o005001,
    0o012701, 0o000001,
    0o000772,
    0o044105, // "HE"
    0o046120, // "LP"
    0o000314, // 03:14
    0o007007, // BEL
  ]);
  writeWords(mem, 0o002000, [
    0o044105, 0o046120, 0o000314, 0o177570,
    0o052124, 0o054460, 0o000000, 0o000007,
  ]);
  return 0o001000;
}

export function createInitialPDP11State(programId = 'unix-idle'): PDP11State {
  const memory = new Uint16Array(PDP11_MEM_WORDS);
  const startAddr = loadProgramIntoMemory(memory, programId);
  const meta = PDP11_PROGRAMS.find((p) => p.id === programId) ?? PDP11_PROGRAMS[0];
  const firstWord = memory[startAddr >>> 1] ?? 0;

  return {
    keylock: 'POWER',
    switchRegister: meta.defaultSr,
    enableSwitch: true,
    lampTest: false,
    addrSelect: 'CONS_PHY',
    dataSelect: 'DATA_PATHS',
    addressRegister: startAddr,
    dataRegister: firstWord,
    displayRegister: 0o000303,
    pc: startAddr,
    regs: [0o000003, 0, 0, 0, 0, 0, 0o000700, startAddr],
    pswN: false,
    pswZ: false,
    pswV: false,
    pswC: false,
    running: true,
    adrsErr: false,
    parErr: false,
    examStepArmed: false,
    depStepArmed: false,
    programId,
    cycleCount: 0,
    memory,
    note: `Запущена программа: ${meta.shortLabel} (${formatOctal(startAddr, 6)}₈)`,
    anomalyStep: 0,
    muAdrs: 0o0124,
  };
}

export function computeStatusLeds(state: PDP11State): PDP11StatusLeds {
  const powered = state.keylock !== 'OFF';
  if (!powered) {
    return {
      parErr: false,
      adrsErr: false,
      run: false,
      pause: false,
      master: false,
      user: false,
      sup: false,
      kernel: false,
      dataMode: false,
      addr16: false,
      addr18: false,
      addr22: false,
      parHigh: false,
      parLow: false,
      dcLo: false,
      instSpace: false,
      dataSpace: false,
    };
  }

  const isProgPhy = state.addrSelect === 'PROG_PHY';
  const isConsPhy = state.addrSelect === 'CONS_PHY';
  const isUser = state.addrSelect === 'USER_I' || state.addrSelect === 'USER_D';
  const isSup = state.addrSelect === 'SUP_I' || state.addrSelect === 'SUP_D';
  const isKer = state.addrSelect === 'KER_I' || state.addrSelect === 'KER_D';
  const isVirtual = isUser || isSup || isKer;

  return {
    parErr: state.parErr,
    adrsErr: state.adrsErr,
    run: state.running,
    pause: state.running && (state.cycleCount % 7 === 0),
    master: state.running,
    user: isUser,
    sup: isSup,
    kernel: isKer || isConsPhy || isProgPhy,
    dataMode: state.addrSelect.endsWith('_D') || isConsPhy || isProgPhy,
    addr16: false,
    addr18: isVirtual,
    addr22: isConsPhy || isProgPhy,
    parHigh: state.parErr,
    parLow: false,
    dcLo: false,
    instSpace: state.addrSelect.endsWith('_I'),
    dataSpace: state.addrSelect.endsWith('_D') || isConsPhy,
  };
}

export function getDisplayedAddress(state: PDP11State): number {
  if (state.keylock === 'OFF') return 0;
  return state.addressRegister & 0x3fffff;
}

export function getDisplayedData(state: PDP11State): number {
  if (state.keylock === 'OFF') return 0;
  switch (state.dataSelect) {
    case 'DISPLAY_REG':
      return state.displayRegister & 0xffff;
    case 'MU_ADRS':
      return state.muAdrs & 0xffff;
    case 'BUS_REG':
      return state.switchRegister & 0xffff;
    case 'DATA_PATHS':
    default:
      return state.dataRegister & 0xffff;
  }
}

export function toggleSwitchBit(state: PDP11State, bit: number): PDP11State {
  if (state.keylock === 'LOCK') {
    return { ...state, note: 'Панель заблокирована ключом (PANEL LOCK)' };
  }
  const mask = 1 << bit;
  const nextSr = (state.switchRegister ^ mask) & 0x3fffff;
  return {
    ...state,
    switchRegister: nextSr,
    note: `SR[${bit}] → ${(nextSr & mask) ? 1 : 0} · ${formatOctal(nextSr, 8)}₈`,
  };
}

export function operateControlSwitch(state: PDP11State, id: ControlSwitchId): PDP11State {
  if (state.keylock === 'OFF') {
    return { ...state, note: 'Питание выключено — поверните ключ в POWER' };
  }
  if (state.keylock === 'LOCK') {
    return { ...state, note: 'Панель заблокирована ключом (PANEL LOCK)' };
  }

  switch (id) {
    case 'ENABLE_HALT': {
      const nextEnable = !state.enableSwitch;
      if (!nextEnable && state.running) {
        return {
          ...state,
          enableSwitch: false,
          running: false,
          addressRegister: state.pc,
          dataRegister: state.memory[(state.pc >>> 1) & (PDP11_MEM_WORDS - 1)] ?? 0,
          examStepArmed: false,
          depStepArmed: false,
          note: `HALT · PC = ${formatOctal(state.pc, 6)}₈`,
        };
      }
      return {
        ...state,
        enableSwitch: nextEnable,
        note: nextEnable ? 'Переключатель ENABLE (готов к запуску)' : 'Переключатель HALT (пошаговый режим)',
      };
    }

    case 'LOAD_ADRS': {
      const sr = state.switchRegister & 0x3fffff;
      const odd = (sr & 1) !== 0;
      const aligned = sr & ~1;
      return {
        ...state,
        addressRegister: aligned,
        adrsErr: odd,
        examStepArmed: false,
        depStepArmed: false,
        note: odd
          ? `LOAD ADRS: нечётный адрес ${formatOctal(sr, 8)}₈ (ADRS ERR)`
          : `LOAD ADRS → ${formatOctal(aligned, 8)}₈`,
      };
    }

    case 'EXAM': {
      const nextAddr = state.examStepArmed
        ? (state.addressRegister + 2) & 0x3ffffe
        : state.addressRegister & 0x3ffffe;
      const outOfBounds = nextAddr >= PDP11_MEM_WORDS * 2 && nextAddr !== DISPLAY_REG_ADDR;
      let word = 0;
      if (nextAddr === DISPLAY_REG_ADDR) {
        word = state.displayRegister;
      } else if (!outOfBounds) {
        word = state.memory[nextAddr >>> 1];
      }
      return {
        ...state,
        addressRegister: nextAddr,
        dataRegister: word,
        adrsErr: outOfBounds,
        examStepArmed: true,
        depStepArmed: false,
        note: outOfBounds
          ? `EXAM ${formatOctal(nextAddr, 6)}₈ → ADRS ERR`
          : `EXAM [${formatOctal(nextAddr, 6)}₈] = ${formatOctal(word, 6)}₈`,
      };
    }

    case 'DEP': {
      const nextAddr = state.depStepArmed
        ? (state.addressRegister + 2) & 0x3ffffe
        : state.addressRegister & 0x3ffffe;
      const val = state.switchRegister & 0xffff;
      const outOfBounds = nextAddr >= PDP11_MEM_WORDS * 2 && nextAddr !== DISPLAY_REG_ADDR;
      if (outOfBounds) {
        return {
          ...state,
          addressRegister: nextAddr,
          dataRegister: val,
          adrsErr: true,
          depStepArmed: true,
          examStepArmed: false,
          note: `DEP ${formatOctal(nextAddr, 6)}₈ → ADRS ERR`,
        };
      }
      const nextMem = new Uint16Array(state.memory);
      let nextDisp = state.displayRegister;
      if (nextAddr === DISPLAY_REG_ADDR) {
        nextDisp = val;
      } else {
        nextMem[nextAddr >>> 1] = val;
      }
      return {
        ...state,
        memory: nextMem,
        addressRegister: nextAddr,
        dataRegister: val,
        displayRegister: nextDisp,
        adrsErr: false,
        depStepArmed: true,
        examStepArmed: false,
        note: `DEP [${formatOctal(nextAddr, 6)}₈] ← ${formatOctal(val, 6)}₈`,
      };
    }

    case 'START': {
      const startPc = state.addressRegister & 0xfffe;
      if (!state.enableSwitch) {
        return {
          ...state,
          pc: startPc,
          regs: [...state.regs.slice(0, 7), startPc],
          adrsErr: false,
          note: `START в режиме HALT · PC = ${formatOctal(startPc, 6)}₈`,
        };
      }
      return {
        ...state,
        pc: startPc,
        regs: [...state.regs.slice(0, 7), startPc],
        running: true,
        adrsErr: false,
        parErr: false,
        examStepArmed: false,
        depStepArmed: false,
        note: `RUN · старт с ${formatOctal(startPc, 6)}₈`,
      };
    }

    case 'CONT': {
      if (state.enableSwitch) {
        return {
          ...state,
          running: true,
          adrsErr: false,
          note: `CONT → продолжение с ${formatOctal(state.pc, 6)}₈`,
        };
      }
      // Single-step one instruction when HALT is active
      return stepPDP11Cycle(state, true);
    }

    case 'S_INST': {
      if (state.running) {
        return {
          ...state,
          running: false,
          note: `Останов на ${formatOctal(state.pc, 6)}₈`,
        };
      }
      return stepPDP11Cycle(state, true);
    }

    default:
      return state;
  }
}

/** Authentic-feeling program step driving the BlinkenLights arrays */
export function stepPDP11Cycle(state: PDP11State, forceStep = false): PDP11State {
  if (state.keylock === 'OFF') return state;
  if (!state.running && !forceStep) return state;

  const c = state.cycleCount + 1;
  const srLow = state.switchRegister & 0xffff;
  const regs = [...state.regs];
  let pc = state.pc;
  let disp = state.displayRegister;
  let data = state.dataRegister;
  let addr = state.addressRegister;
  let mu = (state.muAdrs + 1) & 0o777;
  let anom = state.anomalyStep;

  if (state.programId === 'unix-idle') {
    // Iconic dual rotating + sweeping UNIX v6 idle pattern on LEDs
    const shift = c % 16;
    const width = 2 + (srLow & 0x03);
    let pat = 0;
    for (let i = 0; i < width; i++) {
      pat |= 1 << ((shift + i) % 16);
    }
    const mirror = (1 << (15 - shift)) | (1 << ((16 - shift) % 16));
    disp = (pat ^ (c & 1 ? mirror : 0)) & 0xffff;
    data = disp;
    const pcOffsets = [0o001000, 0o001004, 0o001010, 0o001012, 0o001014];
    pc = pcOffsets[c % pcOffsets.length];
    addr = c % 5 === 1 ? DISPLAY_REG_ADDR : pc;
    mu = 0o0120 + (c % 24);
  } else if (state.programId === 'chase') {
    const dir = (srLow & 0x8000) !== 0 ? -1 : 1;
    const mask = (srLow & 0x0fff) || 0o000007;
    const rot = ((c * dir) % 16 + 16) % 16;
    disp = (((mask << rot) | (mask >>> (16 - rot))) & 0xffff) >>> 0;
    data = disp;
    pc = 0o001004 + (c % 3) * 2;
    addr = pc;
    mu = 0o0240 + (c % 16);
  } else if (state.programId === 'counter') {
    const inc = srLow || 1;
    const nextR0 = (regs[0] + inc) & 0xffff;
    regs[0] = nextR0;
    disp = nextR0;
    data = nextR0;
    pc = 0o001002 + (c % 4) * 2;
    addr = (0o001000 + ((c % 4) * 2)) & 0xffff;
    mu = 0o0310 + (c % 12);
  } else if (state.programId === 'memwalk') {
    const offset = (c % 32) * 2;
    const bit = 1 << (c % 16);
    const targetAddr = 0o002000 + offset;
    const mem = new Uint16Array(state.memory);
    mem[targetAddr >>> 1] = bit;
    disp = bit;
    data = bit;
    pc = 0o001010;
    addr = targetAddr;
    regs[0] = bit;
    regs[1] = targetAddr;
    regs[7] = pc;
    return {
      ...state,
      memory: mem,
      regs,
      pc,
      addressRegister: addr,
      dataRegister: data,
      displayRegister: disp,
      muAdrs: 0o0420 + (c % 20),
      cycleCount: c,
      note: forceStep ? `STEP · [${formatOctal(addr, 6)}₈] = ${formatOctal(data, 6)}₈` : state.note,
    };
  } else {
    // Night Shift Anomaly (subtle blinking "HELP" / "0314" ASCII bit patterns)
    const seq = [
      { word: 0o044105, addr: 0o002000, msg: 'TTY0 · HE' }, // 'HE'
      { word: 0o046120, addr: 0o002002, msg: 'TTY0 · LP' }, // 'LP'
      { word: 0o000314, addr: 0o177570, msg: 'INT 03:14' }, // 03:14
      { word: 0o104002, addr: 0o177560, msg: 'CON IN' },
      { word: 0o001016, addr: 0o001000, msg: 'MOV SR' },
      { word: 0o000007, addr: 0o177566, msg: 'BEL ^G' },
    ];
    const phase = Math.floor(c / 4) % seq.length;
    const item = seq[phase];
    const flicker = (c % 4 === 3) ? (item.word ^ 0o000003) : item.word;
    disp = flicker;
    data = flicker;
    addr = item.addr;
    pc = 0o001000 + (c % 4) * 2;
    anom = phase;
    mu = 0o0700 + (c % 32);
    regs[0] = flicker;
    regs[7] = pc;
    return {
      ...state,
      regs,
      pc,
      addressRegister: addr,
      dataRegister: data,
      displayRegister: disp,
      muAdrs: mu,
      cycleCount: c,
      anomalyStep: anom,
      note: forceStep ? `STEP · ${item.msg} (${formatOctal(data, 6)}₈)` : `Night Shift · ${item.msg}`,
    };
  }

  regs[7] = pc;
  return {
    ...state,
    regs,
    pc,
    addressRegister: addr,
    dataRegister: data,
    displayRegister: disp,
    muAdrs: mu,
    cycleCount: c,
    note: forceStep ? `STEP · PC ${formatOctal(pc, 6)}₈ · DATA ${formatOctal(data, 6)}₈` : state.note,
  };
}
