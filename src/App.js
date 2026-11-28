import React, { useState, useRef, useEffect } from "react";
import AvrgirlArduino from "avrgirl-arduino";

function App() {
  const monitorBaudRates = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
  const maxMonitorCharacters = 100000;
  const boardChoices = [ //Testing values: working | notTested | notWorking
    { name: "EnviroDIY Mayfly", value: "mayfly", tested: true },
    { name: "Arduino Uno", value: "uno", tested: false },
    { name: "Arduino Mega", value: "mega", tested: false },
    { name: "Arduino ADK", value: "adk", tested: false },
    { name: "Arduino Nano", value: "nano", tested: true },
    { name: "Arduino Nano (with new bootloader)", value: "nano (new bootloader)", tested: false },
    { name: "Arduino Lilypad USB", value: "lilypad-usb", tested: false },
    { name: "Arduino Yun", value: "yun", tested: false },
    { name: "Arduino Esplora", value: "esplora", tested: false },
    { name: "Tiny Circuits Tinyduino", value: "tinyduino", tested: false },
    { name: "SparkFun Pro Micro	", value: "sf-pro-micro", tested: false },
    { name: "Qtechknow Qduino", value: "qduino", tested: false },
    { name: "Pinoccio Scout", value: "pinoccio", tested: false },
    { name: "Femtoduino IMUduino", value: "imuduino", tested: false },
    { name: "Adafruit Feather 32u4 Basic Proto", value: "feather", tested: false },
    { name: "Adafruit Circuit Playground", value: "circuit-playground-classic", tested: false },
    { name: "BQ ZUM", value: "bqZum", tested: false },
    { name: "BQ ZUM Core 2", value: "zumcore2", tested: false },
    { name: "BQ ZUM Junior	", value: "zumjunior", tested: false },

  ];

  const fileInput = useRef(null);
  const selectedFile = useRef(null);
  const monitorPort = useRef(null);
  const monitorReader = useRef(null);
  const monitorReadLoop = useRef(null);
  const monitorDisconnectRequested = useRef(false);
  const monitorOutputElement = useRef(null);
  const [board, updateBoard] = useState(boardChoices[0].value);
  const [fileName, updateFileName] = useState("");
  const [uploadStatus, updateUploadStatus] = useState("");
  const [uploadStatusTitle, updateUploadStatusTitle] = useState("");
  const [uploadStatusMsg, updateUploadStatusMsg] = useState("");
  const [browserSupported, updateBrowserSupported] = useState(true);
  const [infoBoardSelectHover, setInfoBoardSelectHover] = useState(false);
  const [monitorBaudRate, setMonitorBaudRate] = useState(115200);
  const [monitorStatus, setMonitorStatus] = useState("disconnected");
  const [monitorOutput, setMonitorOutput] = useState("");
  const [monitorError, setMonitorError] = useState("");



  useEffect(() => {
    updateBrowserSupported('serial' in navigator);
  }, []);

  useEffect(() => {
    if (monitorOutputElement.current) {
      monitorOutputElement.current.scrollTop = monitorOutputElement.current.scrollHeight;
    }
  }, [monitorOutput]);

  useEffect(() => () => {
    monitorDisconnectRequested.current = true;
    if (monitorReader.current) {
      monitorReader.current.cancel().catch(() => {});
    } else if (monitorPort.current) {
      monitorPort.current.close().catch(() => {});
    }
  }, []);



  const showUploadError = error => {
    updateUploadStatus("error");
    updateUploadStatusTitle("Error Flashing Arduino!");
    updateUploadStatusMsg(error instanceof Error ? error.message : String(error));
  };

  const appendMonitorOutput = text => {
    if (!text) return;

    setMonitorOutput(output => (output + text).slice(-maxMonitorCharacters));
  };

  const readSerialOutput = async (port, reader) => {
    const decoder = new TextDecoder();

    try {
      while (!monitorDisconnectRequested.current) {
        const { value, done } = await reader.read();
        if (done) break;
        appendMonitorOutput(decoder.decode(value, { stream: true }));
      }
      appendMonitorOutput(decoder.decode());
    } catch (error) {
      if (!monitorDisconnectRequested.current) {
        setMonitorError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      try {
        reader.releaseLock();
      } catch (error) {
        console.warn("Could not release the serial monitor reader.", error);
      }

      if (monitorReader.current === reader) monitorReader.current = null;

      try {
        await port.close();
      } catch (error) {
        if (!monitorDisconnectRequested.current) {
          setMonitorError(error instanceof Error ? error.message : String(error));
        }
      }

      if (monitorPort.current === port) monitorPort.current = null;
      setMonitorStatus("disconnected");
    }
  };

  const connectSerialMonitor = async () => {
    if (monitorStatus !== "disconnected") return;

    setMonitorStatus("connecting");
    setMonitorError("");
    monitorDisconnectRequested.current = false;

    let port;
    try {
      port = await navigator.serial.requestPort();
      await port.open({ baudRate: Number(monitorBaudRate) });

      const reader = port.readable.getReader();
      monitorPort.current = port;
      monitorReader.current = reader;
      setMonitorStatus("connected");
      monitorReadLoop.current = readSerialOutput(port, reader);
    } catch (error) {
      if (port && (port.readable || port.writable)) {
        try {
          await port.close();
        } catch (closeError) {
          console.warn("Could not close the serial monitor port.", closeError);
        }
      }
      setMonitorStatus("disconnected");
      setMonitorError(error instanceof Error ? error.message : String(error));
    }
  };

  const disconnectSerialMonitor = async () => {
    if (monitorStatus === "disconnected") return;

    monitorDisconnectRequested.current = true;
    setMonitorStatus("disconnecting");
    setMonitorError("");

    try {
      if (monitorReader.current) await monitorReader.current.cancel();
      if (monitorReadLoop.current) await monitorReadLoop.current;
    } catch (error) {
      setMonitorError(error instanceof Error ? error.message : String(error));
      setMonitorStatus("disconnected");
    } finally {
      monitorReadLoop.current = null;
    }
  };

  const openSerialMonitor = async () => {
    clearStatus();
    await connectSerialMonitor();
  };



  const handleSubmit = async e => {
    e.preventDefault();

    if (monitorStatus !== "disconnected") {
      await disconnectSerialMonitor();
    }

    updateUploadStatus("flashing");
    updateUploadStatusTitle("Flashing Arduino...");
    updateUploadStatusMsg("");


    const reader = new FileReader();

    reader.onload = event => {
      const filecontents = event.target.result;

      try {
        const avrgirl = new AvrgirlArduino({
          board: board,
          debug: true
        });

        avrgirl.flash(filecontents, error => {
          if (error) {
            showUploadError(error);

          } else {
            console.info("flash successful");
            updateUploadStatus("done");
            updateUploadStatusTitle("Flash Successful!");
            updateUploadStatusMsg("Successfully flashed the Arduino! Open the serial monitor to view output from the new program.");
          }
        });
      } catch (error) {
        showUploadError(error);
      }
    };

    reader.onerror = () => showUploadError(reader.error || new Error("Could not read the selected file."));

    try {
      reader.readAsArrayBuffer(selectedFile.current);
    } catch (error) {
      showUploadError(error);
    }
  };

  const clearStatus = () => {
    updateUploadStatus("");
    updateUploadStatusTitle("");
    updateUploadStatusMsg("");
  };

  const clearFileInput = () => {
    updateFileName("");
    selectedFile.current = null;
    if (fileInput) fileInput.current.value = null;
  };

  const selectFile = file => {
    if (!file) return;

    selectedFile.current = file;
    updateFileName(file.name);
  };

  const handleFileDrop = event => {
    event.preventDefault();
    selectFile(event.dataTransfer.files[0]);
  };

  const BoardOptions = boardChoices.map((board, i) => <option value={board.value} key={i}>{board.name} {board.tested ? '✅' : ''}</option>);


  const monitorStatusLabel = {
    connected: "Connected",
    connecting: "Connecting...",
    disconnected: "Disconnected",
    disconnecting: "Disconnecting..."
  }[monitorStatus];

  return (
    <div className="ed-app">
      {!browserSupported && (
        <div className="ed-overlay" role="alert">
          <div className="ed-dialog">
            <h2>Browser not supported</h2>
            <p>This tool requires Web Serial. Open it in a supported desktop browser, such as Chrome or Edge.</p>
            <p><a href="https://caniuse.com/web-serial">Browser compatibility</a></p>
            <p><a href="https://github.com/EnviroDIY/arduino-web-flasher">EnviroDIY GitHub repository</a></p>
          </div>
        </div>
      )}
      {uploadStatus && (
        <div className="ed-overlay" role="dialog" aria-modal="true" aria-label={uploadStatusTitle}>
          <div className="ed-dialog">
            {uploadStatus === "flashing" && <span className="loader" />}
            {uploadStatus === "done" && <span className="ed-success-icon" aria-hidden="true">✓</span>}
            <h2>{uploadStatusTitle}</h2>
            <p>{uploadStatusMsg}</p>
            {uploadStatusMsg && <div className="ed-dialog-actions">
              {uploadStatus === "done" && <button type="button" className="ed-button ed-primary" onClick={openSerialMonitor}>Open Serial Monitor</button>}
              <button type="button" className="ed-button ed-secondary" onClick={clearStatus}>Close</button>
            </div>}
          </div>
        </div>
      )}
      <div className="ed-shell">
        <header className="ed-header">
          <img className="ed-logo" src="data:image/jpeg;base64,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" alt="EnviroDIY" />
          <div>
            <h1>EnviroDIY Firmware Uploader</h1>
            <p>Browser-based programming and serial monitoring</p>
          </div>
        </header>
        <main className="ed-grid">
          <form id="uploadForm" onSubmit={handleSubmit} className="ed-panel ed-upload">
            <div className="ed-panel-title">
              <h2>Firmware upload</h2>
              <p>Program your data logger directly from your browser.</p>
            </div>
            <div className="ed-field">
              <div className="ed-label-row">
                <label htmlFor="boardType">Target board</label>
                <button type="button" className="ed-info" aria-label="Board compatibility information"
                  onMouseEnter={() => setInfoBoardSelectHover(true)} onMouseLeave={() => setInfoBoardSelectHover(false)}
                  onFocus={() => setInfoBoardSelectHover(true)} onBlur={() => setInfoBoardSelectHover(false)}
                  onClick={() => setInfoBoardSelectHover(value => !value)}>ⓘ</button>
                {infoBoardSelectHover && <span role="tooltip" className="ed-tooltip">Boards with a checkmark have been verified by the community. Compatibility is not guaranteed for all boards.</span>}
              </div>
              <select id="boardType" value={board} onChange={event => updateBoard(event.target.value)}>{BoardOptions}</select>
            </div>
            <div className="ed-field">
              <label htmlFor="dropzone-file">Firmware file</label>
              <input id="dropzone-file" ref={fileInput} type="file" className="ed-file-input" onChange={event => selectFile(event.target.files[0])} />
              {!fileName ? (
                <label htmlFor="dropzone-file" className="ed-drop" onDragOver={event => event.preventDefault()} onDrop={handleFileDrop}>
                  <svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/></svg>
                  <strong>Select or drop firmware file</strong>
                  <span>.hex or .bin files</span>
                </label>
              ) : (
                <div className="ed-selected" onDragOver={event => event.preventDefault()} onDrop={handleFileDrop}>
                  <span>{fileName}</span><button type="button" className="ed-button ed-secondary" onClick={clearFileInput} aria-label="Remove selected firmware file">×</button>
                </div>
              )}
              <p className="ed-hint">Need a firmware file? <a href="https://randomnerdtutorials.com/bin-binary-files-sketch-arduino-ide/">Export a compiled sketch from Arduino IDE.</a></p>
            </div>
            <button disabled={!fileName} type="submit" className="ed-button ed-primary ed-upload-button">Upload firmware</button>
            <p className="ed-hint ed-usb">Connect your data logger via USB before uploading.</p>
          </form>
          <section aria-labelledby="serial-monitor-title" className="ed-panel ed-monitor">
            <div className="ed-monitor-header">
              <div className="ed-panel-title">
                <h2 id="serial-monitor-title">Serial monitor</h2>
                <p className={monitorStatus === "connected" ? "ed-status ed-connected" : "ed-status"}><span aria-hidden="true" />{monitorStatusLabel}</p>
              </div>
              <div className="ed-controls">
                <label htmlFor="monitor-baud-rate">Baud</label>
                <select id="monitor-baud-rate" value={monitorBaudRate} disabled={monitorStatus !== "disconnected"} onChange={event => setMonitorBaudRate(event.target.value)}>
                  {monitorBaudRates.map(baudRate => <option value={baudRate} key={baudRate}>{baudRate}</option>)}
                </select>
                {monitorStatus === "connected" || monitorStatus === "disconnecting" ?
                  <button type="button" disabled={monitorStatus === "disconnecting"} onClick={disconnectSerialMonitor} className="ed-button ed-danger">Disconnect</button> :
                  <button type="button" disabled={monitorStatus === "connecting"} onClick={connectSerialMonitor} className="ed-button ed-green">Connect</button>}
                <button type="button" onClick={() => setMonitorOutput("")} className="ed-button ed-secondary">Clear</button>
              </div>
            </div>
            {monitorError && <p role="alert" className="ed-error">{monitorError}</p>}
            <pre ref={monitorOutputElement} aria-live="polite" aria-label="Serial output" className="ed-terminal">{monitorOutput || "Connect to a serial port to view output from your program."}</pre>
            <p className="ed-hint ed-monitor-hint">Match the baud rate used by <code>Serial.begin()</code> in your sketch.</p>
          </section>
        </main>
        <footer className="ed-footer">
          <p><a href="https://www.envirodiy.org/">EnviroDIY</a> · Stroud Water Research Center</p>
          <p>Adapted from <a href="https://github.com/andreasNordstrand/arduino-web-flasher">Arduino Web Flasher</a> · Built on <a href="https://github.com/noopkat/avrgirl-arduino">avrgirl-arduino</a> · <a href="https://github.com/EnviroDIY/arduino-web-flasher">Source code and issues</a></p>
        </footer>
      </div>
    </div>
  );
}

export default App;

// cSpell:ignore filecontents checkmark
