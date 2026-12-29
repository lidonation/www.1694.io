import React from 'react';
interface ToastCardProps {
  type: 'warning' | 'info';
  text: string;
}
const ToastCard = ({ type, text }: ToastCardProps) => {
  return (
    <div
      className={`w-inherit gap-space-7 py-space-3 flex flex-row items-center border-l-8 ${type === 'warning' ? 'border-l-orange-300' : 'border-l-green-300'} bg-white`}
    >
      <img
        className="mx-space-3 lg:mx-space-6"
        src={`/svgs/toastsvgs/${type === 'warning' ? 'alert-triangle.svg' : 'notes.svg'}`}
        alt="Alert icon"
      />
      <div className="gap-space-2 flex flex-col text-black">
        <p className="text-xl font-black">
          {type === 'warning' ? 'Warning' : 'Note'}
        </p>
        <p>{text}</p>
      </div>
    </div>
  );
};

export default ToastCard;
