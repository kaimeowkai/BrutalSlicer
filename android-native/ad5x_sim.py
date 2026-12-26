"""Loopback fixture. Pair emulator to 10.0.2.2 with PREVIEW123 and 123456."""
import base64, json, io, zipfile, time
from http.server import BaseHTTPRequestHandler, HTTPServer

class Mock(BaseHTTPRequestHandler):
    def do_POST(self):
        body=self.rfile.read(int(self.headers['Content-Length']))
        response={'code':0}
        if self.path=='/detail':
            assert json.loads(body)==dict(serialNumber='PREVIEW123',checkCode='123456')
            response['detail']=dict(name='Local emulator',serialNumber='PREVIEW123',status='ready',errorCode='0',pid='0026',
                rightTemp=23,platTemp=22,matlStationInfo=dict(slotInfos=[
                    dict(slotId=1,hasFilament=True,materialName='PLA',materialColor='#26A69A'),
                    dict(slotId=2,hasFilament=True,materialName='ASA',materialColor='#AAAAAA')]))
        elif self.path=='/uploadGcode':
            assert self.headers['serialNumber']=='PREVIEW123' and self.headers['checkCode']=='123456'
            assert self.headers['printNow']=='false' and self.headers['useMatlStation']=='true'
            mapping=json.loads(base64.b64decode(self.headers['materialMappings']))
            assert mapping[0]['slotId']==1 and mapping[0]['toolId']==0 and mapping[0]['materialName']=='PLA'
            data=body.split(b'\r\n\r\n',1)[1][:int(self.headers['fileSize'])]
            assert b'name="gcodeFile"' in body and zipfile.ZipFile(io.BytesIO(data)).testzip() is None
            print('Upload only verified',len(data),mapping,flush=True)
            self.server.done=True
        else:self.send_error(404);return
        out=json.dumps(response).encode()
        self.send_response(200);self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(out)));self.end_headers();self.wfile.write(out)
server=HTTPServer(('127.0.0.1',8898),Mock)
server.timeout=1
server.done=False
stop=time.monotonic()+600
while not server.done and time.monotonic()<stop:server.handle_request()
