import "dotenv/config"
import * as sdk from "microsoft-cognitiveservices-speech-sdk"
import readline from "node:readline/promises"
import { spawn } from "node:child_process"

const { SPEECH_ENDPOINT, SPEECH_KEY, PA_LANGUAGE, MIC_DEVICE } = process.env

if (!SPEECH_ENDPOINT || !SPEECH_KEY){
 console.error("Es necesario el endpoint y la clave, verifique .env")
 process.exit(1)
}

if(!MIC_DEVICE){
 console.error("Debe definir el input para el generador de ondas (micrófono)")
 process.exit(1)
}

const FRUTAS = [
  "apple",
  "banana",
  "strawberry",
  "pineapple",
  "watermelon",
  "cherry",
  "orange",
  "grape"
]

const speechConfig = sdk.SpeechConfig.fromEndpoint(
  new URL(SPEECH_ENDPOINT), SPEECH_KEY
)
//Para esta ocasión se procesa en Inglés
speechConfig.speechRecognitionLanguage = PA_LANGUAGE || "en-US"

function evaluarPalabra(palabra){
  return new Promise((resolve, reject) => {

    const pushStream = sdk.AudioInputStream.createPushStream(
      sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1)
    )
    const audioConfig = sdk.AudioConfig.fromStreamInput(pushStream)
    const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig)

    //Texto de referencia = la palabra que debería pronunciarse
    const pronConfig = new sdk.PronunciationAssessmentConfig(
      palabra,
      sdk.PronunciationAssessmentGradingSystem.HundredMark,
      sdk.PronunciationAssessmentGranularity.Phoneme,
      true
    )
    //El modelo trabajará en base a la pronunciación (leer, ni generar)
    pronConfig.applyTo(recognizer)

    //Detección del micrófono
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

    let terminado = false

    //Función para finalizar
    const cerrar = () => {
      if (terminado) return
      terminado = true
      ffmpeg.kill()
      pushStream.close()
      recognizer.close()
    }

    //Eventos de FFmpeg
    ffmpeg.on("error", (error) => {
      cerrar()
      reject(
        error.code === 'ENOENT'
          ? new Error('No se encontró FFmpeg')
          : error
      )
    })

    ffmpeg.stderr.on("data", (error) => { console.error(error.toString()) })

    //Envía todo el audio a Azure
    ffmpeg.stdout.on("data", (data) => {
      pushStream.write(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
      )
    })

    //Solo la primera vez que llega audio
    ffmpeg.stdout.once("data", () => { console.log("Habla ahora....") })

    //El algoritmo termina solo cuando detecta que dejaste de hablar
    recognizer.recognizeOnceAsync(
      (result) => {
        let salida

        if (result.reason === sdk.ResultReason.RecognizedSpeech){
          const pa = sdk.PronunciationAssessmentResult.fromResult(result)
          const palabraDetalle = pa.detailResult?.Words?.[0]

          //Objeto que contiene toda la metadata
          salida = {
            ok: true,
            reconocido: result.text,
            pronunciacion: pa.pronunciationScore,
            precision: pa.accuracyScore,
            fluidez: pa.fluencyScore,
            completitud: pa.completenessScore,
            tipoError: palabraDetalle?.PronunciationAssessment?.ErrorType ?? "None",
            fonemas: (palabraDetalle?.Phonemes ?? []).map((p) => ({
              fonema: p.Phoneme,
              puntaje: p.PronunciationAssessment?.AccuracyScore
            }))
          }
        }//fin validacion sdk
        else if (result.reason === sdk.ResultReason.NoMatch){
          //Muestra el motivo: silencio, ruido o no reconocido
          const detalle = sdk.NoMatchDetails.fromResult(result)
          salida = {
            ok: false,
            motivo: `No se detectó la voz (${sdk.NoMatchReason[detalle.reason]})`
          }
        }
        else{
          const detalle = sdk.CancellationDetails.fromResult(result)
          salida = { ok: false, motivo: detalle.errorDetails || "Reconocimiento cancelado" }
        }

        cerrar()
        resolve(salida)
      },//fin(result)
      (error) => {
        cerrar()
        reject(new Error(String(error)))
      }
    )//recognizeOnceAsync

  })
}

//Excelente, aceptable
function nivel(puntaje){
  if (puntaje >= 80) return "Excelente"
  if (puntaje >= 60) return "Aceptable"
  return "Necesita práctica"
}

function mostrarResultado(palabra, r){
  if(!r.ok){
    console.log(r.motivo)
    return
  }
  //El objeto salida confirma a través de "ok" que funcionó...
  console.log(`Reconocido: ${r.reconocido}`)
  console.log(`Pronunciación: ${r.pronunciacion}`)
  console.log(`Precisión: ${r.precision}`)
  console.log(`Fluidez: ${r.fluidez}`)
  console.log(`Completitud: ${r.completitud}`)

  //Solo en algunos casos hay errores
  if (r.tipoError !== 'None') { console.log(`Tipo de error: ${r.tipoError}`) }

  //Fonemas... es un arreglo (queda pendiente)
  if (r.fonemas.length > 0){

  }
}

async function main(){
  //Permite interactuar con la terminal (entrada/salida)
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const resultados = []

  console.log(`Evaluación de pronunciación Inglés`)
  console.log(`Total de palabras: ${FRUTAS.length}`)

  //Mostramos una fruta a la vez y ejecutamos todo el algoritmo
  for (const palabra of FRUTAS){
    console.log(`\nPalabra: ${palabra}`)
    const respuesta = (await rl.question("Enter para grabar, [s] para saltar, [q] para salir: "))
      .trim()
      .toLowerCase()

    if (respuesta === "q") break
    if (respuesta === "s") continue

    //Evaluación...
    try{
      const r = await evaluarPalabra(palabra) //retorna objeto "salida"
      mostrarResultado(palabra, r)
      if (r.ok) resultados.push({ palabra, ...r })
    }catch(e){
      console.error(e)
    }
  }//fin for

  //Resumen global => RESULTADOS
  if (resultados.length > 0){
    console.log("\n*** RESUMEN ***")
    console.table(
      resultados.map((r) => ({
        palabra: r.palabra,
        pronunciacion: r.pronunciacion,
        precision: r.precision,
        nivel: nivel(r.pronunciacion)
      }))
    )
  }

  rl.close()
  process.exit(0)
}

main()