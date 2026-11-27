import "dotenv/config"
import * as sdk from "microsoft-cognitiveservices-speech-sdk"
import readline from "node:readline"
import { spawn } from "node:child_process"

const { SPEECH_ENDPOINT, SPEECH_KEY, SPEECH_LENGUAGE, MIC_DEVICE } = process.env

if (!SPEECH_ENDPOINT || !SPEECH_KEY){
 console.error("Es necesario el endpoint y la clave, verifique .env")
 process.exit(1)
}

if(!MIC_DEVICE){
 console.error("Debe definir el input para el generador de ondas (micrófono)")
 process.exit(1)
}

//Configuración
const speechConfig = sdk.SpeechConfig.fromEndpoint(
 new URL(SPEECH_ENDPOINT), SPEECH_KEY
)
speechConfig.speechRecognitionLanguage = SPEECH_LENGUAGE || "es-ES"

//Formato requerido por AZURE: WAV PCM 16 Khz, 16 bits, sonido mono
const pushStream = sdk.AudioInputStream.createPushStream(
 sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1)
)

const audioConfig = sdk.AudioConfig.fromStreamInput(pushStream)
const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig)

//Detección de audio...
const ffmpeg = spawn(
 "ffmpeg",
  [
   "-loglevel", "error",
   "-f", "dshow",
   "-i", `audio=${MIC_DEVICE}`,
   "-ar", "16000",
   "-ac", "1",
   "-f", "s16le",
   "pipe:1"
  ],
  { stdio: ["ignore", "pipe", "pipe"] }
 )

//Error en "tuberia" canal de comunicación
ffmpeg.on("error", (error) => {
 if (error.code === 'ENOENT'){
  console.error('No se encontró FFmpeg, proceda a instalarlo con winget install...')
 }else{
  console.error('Error al iniciar FFmpeg, verifique versiones:', error.message)
 }
 process.exit(1)
})

//Error en el procesamiento
ffmpeg.stderr.on("data", (error) => {
 console.error(`FFmpeg detectó un error ${error.toString()}`)
})

//El proceso se ejecuta correctamente
ffmpeg.stdout.on("data", (data) => {
 pushStream.write(data)
})

//Continuamos con "recognizer"
let detenido = false

function detener(){
  if (detenido) return
  detenido = true

  console.log("\nDeteniendo...")
  ffmpeg.kill()
  pushStream.close()

  recognizer.stopContinuousRecognitionAsync(() => {
    recognizer.close()
    process.exit(0)
  }, () => {
    recognizer.close()
    process.exit(1)
  })
}

function limpiarLinea(){
  readline.clearLine(process.stdout, 0)
  readline.cursorTo(process.stdout, 0)
}

//Reconociendo...
recognizer.recognizing = (_sender, e) => {
 limpiarLinea()
 //Imprimir en la consola pero sin saltos de línea
 process.stdout.write(e.result.text)
}

//Identificado
recognizer.recognized = (_sender, e) => {
 if (e.result.reason === sdk.ResultReason.RecognizedSpeech){
  limpiarLinea()
  console.log(e.result.text)
 }
}

//Cancelar
recognizer.canceled = (_sender, e) => {
 if (e.reason === sdk.CancellationReason.Error){
  console.error(`Error: ${e.errorDetails}`)
 }
 detener()
}

//Streamig
recognizer.startContinuousRecognitionAsync(() => {
 console.log(`Escuchando (Idioma: ${speechConfig.speechRecognitionLanguage}) ... habla ahora. Pulsa CTRL + C para detener\n`)
}, (error) => {
 console.error(`Error al iniciar reconocimiento: ${error}`)
 ffmpeg.kill()
 recognizer.close()
})

process.on("SIGINT", detener)