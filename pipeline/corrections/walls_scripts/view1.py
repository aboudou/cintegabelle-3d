import sys; from lib import *
x0,z0,x1,z1=map(float,sys.argv[1:5]); res=float(sys.argv[5]); a=ticks(pcrs(x0,z0,x1,z1,res),x0,z0,res,10); b=ticks(lidview(x0,z0,x1,z1,res),x0,z0,res,10); h=min(len(a),len(b)); cv2.imwrite(sys.argv[6],np.hstack([a[:h],b[:h]]),[1,88])
